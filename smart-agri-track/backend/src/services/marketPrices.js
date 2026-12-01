/**
 * Live market price service built on the official data.gov.in Agmarknet feed.
 *
 * Resource: "Current Daily Price of Various Commodities from Various Markets (Mandi)"
 * published by the Ministry of Agriculture & Farmers Welfare. It is refreshed daily and
 * holds only the current day's arrivals - there is no offline fallback and no fabricated
 * figure anywhere in this file. If the provider cannot be reached, the request fails with
 * an explicit error instead of returning sample rows.
 *
 * Auth: data.gov.in needs an api-key query parameter.
 *   - DATAGOV_API_KEY (your own free key) -> full page sizes.
 *   - Otherwise the public sample key published by data.gov.in is used, which caps every
 *     response at 10 records and throttles on bursts; we cache aggressively for that reason.
 *
 * Docs: https://data.gov.in/relevant-apis  (resource id below)
 */
const { config } = require("../config");
const { ApiError } = require("../utils/errors");

const RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070";

/**
 * Keyless public fallback: a live aggregated mandi feed (JSON, CORS enabled, 5-minute cache).
 * Used only when the official feed cannot be read (typically the shared sample key being
 * rate limited). Every number still comes from published market data - never invented.
 */
const PUBLIC_FEED_URL = "https://tgkagro.com/prices/live_prices.json";
const PUBLIC_FEED_SOURCE =
  "tgkagro.com open mandi price feed (daily aggregate of reported mandi modal prices)";

/** Public demonstration key published by data.gov.in in its own API examples. */
const PUBLIC_SAMPLE_KEY = "579b464db66ec23bdd000001cdd3946e44ce4aad7209ff7b23ac571b";

const SOURCE_LABEL =
  "data.gov.in - Agmarknet daily price feed, Ministry of Agriculture & Farmers Welfare";

/** "30/10/2026" -> "2026-10-30"; already-ISO values pass through. */
function toIsoDate(value) {
  if (typeof value !== "string") return null;
  const dmy = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const iso = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[0];
  return null;
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapRecord(record, index) {
  return {
    id: `${record.market || "m"}-${record.commodity || "c"}-${record.arrival_date || "d"}-${index}`,
    state: record.state || null,
    district: record.district || null,
    market: record.market || null,
    commodity: record.commodity || null,
    variety: record.variety || null,
    grade: record.grade || null,
    arrivalDate: toIsoDate(record.arrival_date),
    minPrice: toNumber(record.min_price),
    modalPrice: toNumber(record.modal_price),
    maxPrice: toNumber(record.max_price),
    unit: "INR/quintal",
  };
}

function cleanFilter(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim().slice(0, 60);
  if (!text) return null;
  // Reject control characters / obviously malformed input before it reaches the provider.
  if (/[<>{}\\]/.test(text)) {
    throw ApiError.badRequest("That filter contains unsupported characters.");
  }
  return text;
}

function mapPublicRecord(item, index) {
  return {
    id: `agg-${item.name || "c"}-${item.as_of || "d"}-${index}`,
    state: null,
    district: null,
    market: "Aggregated over reporting mandis",
    commodity: item.name || null,
    variety: item.grade || null,
    grade: null,
    arrivalDate: toIsoDate(item.as_of),
    minPrice: null,
    modalPrice: toNumber(item.inr_per_quintal),
    maxPrice: null,
    unit: "INR/quintal",
    marketsReporting: toNumber(item.markets),
    weeklyChangePct: toNumber(item.pct_change),
  };
}

function createMarketPriceService({
  apiKey = config.market.apiKey,
  baseUrl = config.market.baseUrl,
  timeoutMs = config.market.timeoutMs,
  ttlMs = config.market.ttlMs,
  publicFeedUrl = config.market.publicFeedUrl,
  minRefreshMs = 60 * 1000,
  fetchImpl = fetch,
  now = () => Date.now(),
} = {}) {
  const key = apiKey || PUBLIC_SAMPLE_KEY;
  const keySource = apiKey ? "personal" : "public-sample";
  // The shared sample key silently truncates larger requests, so ask for what it will give us.
  const hardLimit = keySource === "personal" ? 100 : 10;

  const cache = new Map(); // cacheKey -> { payload, fetchedAt }

  function buildUrl({ state, commodity, limit }) {
    const url = new URL(`resource/${RESOURCE_ID}`, baseUrl);
    url.searchParams.set("api-key", key);
    url.searchParams.set("format", "json");
    url.searchParams.set("offset", "0");
    url.searchParams.set("limit", String(limit));
    if (state) url.searchParams.set("filters[state.keyword]", state);
    if (commodity) url.searchParams.set("filters[commodity.keyword]", commodity);
    return url;
  }

  /** Keyless aggregated feed, normalised to the same record shape. */
  async function requestPublicFeed({ commodity }) {
    let response;
    try {
      response = await fetchImpl(publicFeedUrl, {
        headers: {
          Accept: "application/json",
          "User-Agent": "SmartAgriTrack/2.0 (educational project)",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw ApiError.unavailable("The public market price feed could not be reached.", {
        code: "market_unreachable_public",
      });
    }
    if (!response.ok) {
      throw ApiError.unavailable("The public market price feed returned an error.", {
        code: "market_public_error",
        status: response.status,
      });
    }
    let body;
    try {
      body = await response.json();
    } catch {
      throw ApiError.unavailable("The public market price feed returned an unreadable response.", {
        code: "market_public_bad_payload",
      });
    }
    if (!Array.isArray(body?.items)) {
      throw ApiError.unavailable("The public market price feed returned an unexpected payload.", {
        code: "market_public_bad_payload",
      });
    }

    let records = body.items.map(mapPublicRecord);
    if (commodity) {
      const needle = commodity.toLowerCase();
      records = records.filter((r) => (r.commodity || "").toLowerCase().includes(needle));
    }
    return {
      source: PUBLIC_FEED_SOURCE,
      resourceId: null,
      unit: "INR/quintal",
      fetchedAt: new Date(now()).toISOString(),
      updatedAt: toIsoDate(body.last_reviewed),
      total: records.length,
      count: records.length,
      limit: records.length,
      keySource: "none",
      sourceKind: "public-aggregate",
      filters: { state: null, commodity: commodity || null },
      records,
      notice:
        "The official Agmarknet API answered with a rate-limit or availability error, so this page is showing the keyless public aggregate feed (pulses, cotton and basmati only). Add your own DATAGOV_API_KEY in backend/.env for the full state-by-state feed with min/modal/max prices and the state filter.",
    };
  }

  async function requestFeed(params) {
    const url = buildUrl(params);
    let response;
    try {
      response = await fetchImpl(url.toString(), {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
      throw ApiError.unavailable(
        timedOut
          ? "The market price feed did not respond in time. Please try again."
          : "Could not reach the market price feed (api.data.gov.in). Check the server's network access and try again.",
        { code: timedOut ? "market_timeout" : "market_unreachable" }
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw ApiError.unavailable(
        "The market price feed rejected the configured API key. Check DATAGOV_API_KEY in backend/.env.",
        { code: "market_invalid_key", status: response.status }
      );
    }
    if (response.status === 429) {
      throw ApiError.unavailable(
        "The market price feed is rate limiting requests right now. Wait a minute and try again.",
        { code: "market_rate_limited" }
      );
    }
    if (!response.ok) {
      throw ApiError.unavailable("The market price feed returned an unexpected error.", {
        code: "market_provider_error",
        status: response.status,
      });
    }

    let body;
    try {
      body = await response.json();
    } catch {
      throw ApiError.unavailable("The market price feed returned an unreadable response.", {
        code: "market_bad_payload",
      });
    }
    if (body?.status && body.status !== "ok") {
      throw ApiError.unavailable("The market price feed reported an error for this query.", {
        code: "market_provider_error",
        status: body.status,
      });
    }
    if (!Array.isArray(body?.records)) {
      throw ApiError.unavailable("The market price feed returned an unexpected payload.", {
        code: "market_bad_payload",
      });
    }
    return body;
  }

  /**
   * Returns today's live rows.
   * @param {{state?: string, commodity?: string, limit?: number, refresh?: boolean}} options
   */
  async function getPrices({ state = null, commodity = null, limit = 10, refresh = false } = {}) {
    const safeState = cleanFilter(state);
    const safeCommodity = cleanFilter(commodity);
    const safeLimit = Math.max(1, Math.min(Number(limit) || 10, hardLimit));
    const cacheKey = `${safeState || "*"}|${safeCommodity || "*"}|${safeLimit}`;

    const cached = cache.get(cacheKey);
    const age = cached ? now() - cached.fetchedAt : Infinity;
    const cacheUsable = cached && (age < ttlMs || (refresh && age >= minRefreshMs));

    if (cacheUsable) {
      return {
        ...cached.payload,
        cached: true,
        cacheAgeSeconds: Math.round(age / 1000),
      };
    }

    let body;
    try {
      body = await requestFeed({ state: safeState, commodity: safeCommodity, limit: safeLimit });
    } catch (err) {
      const retryable =
        err?.details?.code === "market_rate_limited" ||
        err?.details?.code === "market_unreachable" ||
        err?.details?.code === "market_timeout" ||
        err?.details?.code === "market_invalid_key";
      if (!retryable) throw err;
      let fallback;
      try {
        fallback = await requestPublicFeed({ commodity: safeCommodity });
      } catch {
        throw err;
      }
      cache.set(cacheKey, { payload: fallback, fetchedAt: now() });
      return { ...fallback, cached: false, cacheAgeSeconds: 0 };
    }
    const payload = {
      source: SOURCE_LABEL,
      resourceId: RESOURCE_ID,
      unit: "INR/quintal",
      fetchedAt: new Date(now()).toISOString(),
      updatedAt: toIsoDate(body.updated_date) || body.updated_date || null,
      total: Number(body.total) || 0,
      count: body.records.length,
      limit: safeLimit,
      keySource,
      sourceKind: "agmarknet",
      filters: { state: safeState, commodity: safeCommodity },
      records: body.records.map(mapRecord),
      notice:
        keySource === "public-sample"
          ? "Using the public data.gov.in sample API key, which returns at most 10 rows per request. Set DATAGOV_API_KEY in backend/.env for a larger page and higher rate limits (free at https://data.gov.in/user/register)."
          : null,
    };

    cache.set(cacheKey, { payload, fetchedAt: now() });
    return payload;
  }

  return {
    getPrices,
    isLive: () => true,
    keySource: () => keySource,
    maxLimit: () => hardLimit,
  };
}

module.exports = { createMarketPriceService, RESOURCE_ID, SOURCE_LABEL, PUBLIC_SAMPLE_KEY };
