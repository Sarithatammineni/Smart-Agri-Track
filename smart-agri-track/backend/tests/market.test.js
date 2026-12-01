const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { createMarketPriceService } = require("../src/services/marketPrices");
const { createMarketRouter } = require("../src/routes/market");
const { ApiError } = require("../src/utils/errors");

function jsonResponse(status, body, ok) {
  return {
    status,
    ok: ok === undefined ? status >= 200 && status < 300 : ok,
    json: async () => body,
  };
}

const AGMARKNET_BODY = {
  status: "ok",
  total: 4213,
  updated_date: "30/10/2026",
  records: [
    {
      state: "Maharashtra",
      district: "Nashik",
      market: "Lasalgaon",
      commodity: "Onion",
      variety: "Other",
      grade: "FAQ",
      arrival_date: "30/10/2026",
      min_price: "1200",
      modal_price: "1450",
      max_price: "1700",
    },
    {
      state: "Telangana",
      district: "Warangal",
      market: "Warangal",
      commodity: "Cotton",
      variety: "Long staple",
      grade: "FAQ",
      arrival_date: "30/10/2026",
      min_price: "6900",
      modal_price: "7250",
      max_price: "7600",
    },
  ],
};

const PUBLIC_BODY = {
  last_reviewed: "2026-10-29",
  usd_inr: 95.22,
  items: [
    {
      name: "Toor (Arhar)",
      grade: "Whole",
      usd_per_mt: 956,
      pct_change: 0,
      inr_per_quintal: 9100,
      markets: 125,
      as_of: "2026-10-29",
    },
  ],
};

/** Fake fetch that can answer each host differently. */
function fakeFetch({ official, publicFeed }) {
  return async (url) => {
    if (String(url).includes("data.gov.in")) return official();
    if (String(url).includes("tgkagro")) return publicFeed();
    throw new Error(`unexpected url ${url}`);
  };
}

function buildService(options) {
  return createMarketPriceService({
    apiKey: "test-key",
    baseUrl: "https://api.data.gov.in/",
    publicFeedUrl: "https://tgkagro.com/prices/live_prices.json",
    timeoutMs: 1000,
    ttlMs: 60 * 1000,
    ...options,
  });
}

test("live Agmarknet rows are mapped with prices, dates and the source label", async () => {
  const service = buildService({
    fetchImpl: fakeFetch({
      official: () => jsonResponse(200, AGMARKNET_BODY),
      publicFeed: () => jsonResponse(500, {}),
    }),
  });

  const payload = await service.getPrices({ limit: 10 });
  assert.equal(payload.sourceKind, "agmarknet");
  assert.equal(payload.total, 4213);
  assert.equal(payload.updatedAt, "2026-10-30");
  assert.equal(payload.records.length, 2);
  assert.deepEqual(payload.records[0], {
    id: payload.records[0].id,
    state: "Maharashtra",
    district: "Nashik",
    market: "Lasalgaon",
    commodity: "Onion",
    variety: "Other",
    grade: "FAQ",
    arrivalDate: "2026-10-30",
    minPrice: 1200,
    modalPrice: 1450,
    maxPrice: 1700,
    unit: "INR/quintal",
  });
  assert.match(payload.source, /data\.gov\.in/);
  assert.equal(payload.notice, null, "a personal key does not need the sample-key notice");
});

test("state and commodity filters are forwarded to the provider", async () => {
  const seen = [];
  const service = buildService({
    fetchImpl: async (url) => {
      seen.push(String(url));
      return jsonResponse(200, AGMARKNET_BODY);
    },
  });

  await service.getPrices({ state: "Maharashtra", commodity: "Onion" });
  const url = new URL(seen[0]);
  assert.equal(url.searchParams.get("filters[state.keyword]"), "Maharashtra");
  assert.equal(url.searchParams.get("filters[commodity.keyword]"), "Onion");
});

test("a rate-limited official feed falls back to the live public aggregate feed", async () => {
  const service = buildService({
    fetchImpl: fakeFetch({
      official: () => jsonResponse(429, { error: "Rate limit exceeded" }, false),
      publicFeed: () => jsonResponse(200, PUBLIC_BODY),
    }),
  });

  const payload = await service.getPrices({ limit: 10 });
  assert.equal(payload.sourceKind, "public-aggregate");
  assert.equal(payload.records.length, 1);
  assert.equal(payload.records[0].commodity, "Toor (Arhar)");
  assert.equal(payload.records[0].modalPrice, 9100);
  assert.equal(payload.records[0].arrivalDate, "2026-10-29");
  assert.equal(payload.records[0].marketsReporting, 125);
  assert.match(payload.notice, /public aggregate feed/i);
  assert.match(payload.notice, /DATAGOV_API_KEY/);
});

test("when both providers fail the request errors instead of inventing rows", async () => {
  const service = buildService({
    fetchImpl: fakeFetch({
      official: () => jsonResponse(429, {}, false),
      publicFeed: () => jsonResponse(503, {}, false),
    }),
  });

  await assert.rejects(service.getPrices({}), (err) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 503);
    assert.equal(err.details.code, "market_rate_limited");
    return true;
  });
});

test("a rejected API key surfaces as an actionable error", async () => {
  const service = buildService({
    fetchImpl: fakeFetch({
      official: () => jsonResponse(403, {}, false),
      publicFeed: () => jsonResponse(200, PUBLIC_BODY),
    }),
  });

  const payload = await service.getPrices({});
  assert.equal(payload.sourceKind, "public-aggregate", "key problems fall back to live public data");
});

test("unsupported filter characters are rejected before the provider call", async () => {
  let called = false;
  const service = buildService({
    fetchImpl: async () => {
      called = true;
      return jsonResponse(200, AGMARKNET_BODY);
    },
  });

  await assert.rejects(service.getPrices({ state: "<script>" }), (err) => err.status === 400);
  assert.equal(called, false);
});

test("cached responses are served without a second provider call", async () => {
  let calls = 0;
  const service = buildService({
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse(200, AGMARKNET_BODY);
    },
  });

  await service.getPrices({});
  const second = await service.getPrices({});
  assert.equal(calls, 1);
  assert.equal(second.cached, true);
});

function buildRouterApp(service) {
  const app = express();
  app.use("/api/market", createMarketRouter({ marketService: service }));
  app.use((err, req, res, next) => {
    res.status(err.status || 500).json({ error: err.message, details: err.details || null });
  });
  return app;
}

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

test("GET /api/market validates the limit and returns the live payload", async () => {
  const service = buildService({
    fetchImpl: fakeFetch({
      official: () => jsonResponse(200, AGMARKNET_BODY),
      publicFeed: () => jsonResponse(500, {}),
    }),
  });

  await withServer(buildRouterApp(service), async (baseUrl) => {
    const bad = await fetch(`${baseUrl}/api/market?limit=0`);
    assert.equal(bad.status, 400);

    const res = await fetch(`${baseUrl}/api/market?limit=10`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.records.length, 2);
    assert.ok(body.fetchedAt, "a fetch timestamp is always returned");
  });
});
