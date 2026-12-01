/**
 * Weather service. Two real providers, same response shape:
 *
 *  - OpenWeatherMap when OPENWEATHER_API_KEY is set (server-side key only).
 *  - Open-Meteo when it is not, because Open-Meteo needs no key. Either way the numbers come
 *    from a live provider; without a reachable provider the request fails with an explicit error
 *    rather than returning invented readings.
 *
 * - Current conditions + 5-day/3-hour forecast, aggregated into daily summaries.
 * - Forward/reverse geocoding for the manual location fallback.
 * - Short-lived cache (SQLite-backed when a db is supplied) to respect provider quotas.
 * - Bounded timeouts and explicit error states.
 */
const { config } = require("../config");
const { ApiError } = require("../utils/errors");

const SEVERE_KEYWORDS = ["storm", "tornado", "hurricane", "cyclone", "squall", "thunderstorm"];

// WMO 4677 weather codes used by Open-Meteo -> { main, description }.
const WMO_CODES = {
  0: ["Clear", "clear sky"],
  1: ["Clear", "mainly clear sky"],
  2: ["Clouds", "partly cloudy"],
  3: ["Clouds", "overcast"],
  45: ["Fog", "fog"],
  48: ["Fog", "depositing rime fog"],
  51: ["Drizzle", "light drizzle"],
  53: ["Drizzle", "moderate drizzle"],
  55: ["Drizzle", "dense drizzle"],
  56: ["Drizzle", "light freezing drizzle"],
  57: ["Drizzle", "dense freezing drizzle"],
  61: ["Rain", "slight rain"],
  63: ["Rain", "moderate rain"],
  65: ["Rain", "heavy rain"],
  66: ["Rain", "light freezing rain"],
  67: ["Rain", "heavy freezing rain"],
  71: ["Snow", "slight snow fall"],
  73: ["Snow", "moderate snow fall"],
  75: ["Snow", "heavy snow fall"],
  77: ["Snow", "snow grains"],
  80: ["Rain", "slight rain showers"],
  81: ["Rain", "moderate rain showers"],
  82: ["Rain", "violent rain showers"],
  85: ["Snow", "slight snow showers"],
  86: ["Snow", "heavy snow showers"],
  95: ["Thunderstorm", "thunderstorm"],
  96: ["Thunderstorm", "thunderstorm with slight hail"],
  99: ["Thunderstorm", "thunderstorm with heavy hail"],
};

function meteoCondition(code) {
  const [main, description] = WMO_CODES[code] || [null, ""];
  return { main, description, icon: null };
}

function round(value, digits = 1) {
  return value === undefined || value === null ? null : Number(Number(value).toFixed(digits));
}

function createWeatherService({
  apiKey = config.weather.apiKey,
  baseUrl = config.weather.baseUrl,
  openMeteoBaseUrl = config.weather.openMeteoBaseUrl,
  openMeteoGeocodingUrl = config.weather.openMeteoGeocodingUrl,
  reverseGeocodeUrl = "https://api.bigdatacloud.net/data/reverse-geocode-client",
  timeoutMs = config.weather.timeoutMs,
  currentTtlMs = config.weather.currentTtlMs,
  forecastTtlMs = config.weather.forecastTtlMs,
  db = null,
  fetchImpl = fetch,
  now = () => Date.now(),
} = {}) {
  const memoryCache = new Map();

  function readCache(key) {
    if (db) {
      const row = db.prepare("SELECT payload, expires_at FROM weather_cache WHERE cache_key = ?").get(key);
      if (row && row.expires_at > now()) return { payload: JSON.parse(row.payload), cached: true };
      return null;
    }
    const entry = memoryCache.get(key);
    if (entry && entry.expiresAt > now()) return { payload: entry.payload, cached: true };
    return null;
  }

  function writeCache(key, payload, ttlMs) {
    const expiresAt = now() + ttlMs;
    if (db) {
      db.prepare(
        `INSERT INTO weather_cache (cache_key, payload, fetched_at, expires_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload,
           fetched_at = excluded.fetched_at, expires_at = excluded.expires_at`
      ).run(key, JSON.stringify(payload), now(), expiresAt);
    } else {
      memoryCache.set(key, { payload, expiresAt });
    }
  }

  function requireKey() {
    if (!apiKey) {
      throw ApiError.unavailable(
        "Weather is not configured on the server. Add OPENWEATHER_API_KEY to backend/.env (free key: https://openweathermap.org/api).",
        { code: "weather_not_configured" }
      );
    }
  }

  async function call(path, params = {}) {
    requireKey();
    const url = new URL(path, baseUrl);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set("appid", apiKey);

    let response;
    try {
      response = await fetchImpl(url.toString(), { signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
      throw ApiError.unavailable(
        timedOut
          ? "The weather provider did not respond in time. Please try again."
          : "Could not reach the weather provider.",
        { code: timedOut ? "weather_timeout" : "weather_unreachable" }
      );
    }

    if (response.status === 401) {
      throw ApiError.unavailable(
        "The weather provider rejected the configured API key. Check OPENWEATHER_API_KEY.",
        { code: "weather_invalid_key" }
      );
    }
    if (response.status === 404) {
      throw ApiError.notFound("No weather data found for that location.");
    }
    if (response.status === 429) {
      throw ApiError.unavailable("The weather provider rate limit was reached. Please try again shortly.", {
        code: "weather_rate_limited",
      });
    }
    if (!response.ok) {
      throw ApiError.unavailable("The weather provider returned an unexpected error.", {
        code: "weather_provider_error",
        status: response.status,
      });
    }
    return response.json();
  }

  // ---------- Open-Meteo (keyless) ----------
  async function callMeteo(url) {
    let response;
    try {
      response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
      throw ApiError.unavailable(
        timedOut
          ? "The weather provider did not respond in time. Please try again."
          : "Could not reach the weather provider.",
        { code: timedOut ? "weather_timeout" : "weather_unreachable" }
      );
    }
    if (response.status === 429) {
      throw ApiError.unavailable("The weather provider rate limit was reached. Please try again shortly.", {
        code: "weather_rate_limited",
      });
    }
    if (!response.ok) {
      throw ApiError.unavailable("The weather provider returned an unexpected error.", {
        code: "weather_provider_error",
        status: response.status,
      });
    }
    return response.json();
  }

  function isoDateInZone(unixSeconds, timeZone) {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: timeZone || "UTC",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(unixSeconds * 1000));
    } catch {
      return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
    }
  }

  function meteoLocation(lat, lon, label, name) {
    const labelText = label || name || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    return { name: name || labelText, label: labelText, country: null, lat, lon };
  }

  function buildMeteoCurrent(data, { lat, lon, label }) {
    const c = data.current || {};
    const daily = data.daily || {};
    const condition = meteoCondition(c.weather_code);
    const windSpeed = c.wind_speed_10m ?? null;
    const isSevere = (c.weather_code ?? 0) >= 95 || (windSpeed !== null && windSpeed > 17);

    return {
      source: "Open-Meteo",
      location: meteoLocation(lat, lon, label),
      observedAt: c.time ? new Date(c.time * 1000).toISOString() : null,
      fetchedAt: new Date(now()).toISOString(),
      temperatureC: round(c.temperature_2m),
      feelsLikeC: round(c.apparent_temperature),
      minTempC: round(daily.temperature_2m_min?.[0]),
      maxTempC: round(daily.temperature_2m_max?.[0]),
      humidityPct: c.relative_humidity_2m ?? null,
      pressureHpa: round(c.pressure_msl, 0),
      windSpeedMs: round(windSpeed),
      windDirectionDeg: c.wind_direction_10m ?? null,
      cloudCoverPct: c.cloud_cover ?? null,
      visibilityM: null,
      rainfallLastHourMm: round(c.precipitation, 2) ?? 0,
      rainfallLast3hMm: null,
      condition,
      sunrise: daily.sunrise?.[0] ? new Date(daily.sunrise[0] * 1000).toISOString() : null,
      sunset: daily.sunset?.[0] ? new Date(daily.sunset[0] * 1000).toISOString() : null,
      isSevere,
    };
  }

  function buildMeteoForecast(data, { lat, lon, label }) {
    const daily = data.daily || {};
    const rows = (daily.time || []).map((unix, index) => ({
      date: isoDateInZone(unix, data.timezone),
      minTempC: round(daily.temperature_2m_min?.[index]),
      maxTempC: round(daily.temperature_2m_max?.[index]),
      avgHumidityPct: null,
      rainChancePct: Math.round(daily.precipitation_probability_max?.[index] ?? 0),
      rainfallMm: round(daily.precipitation_sum?.[index], 2) ?? 0,
      description: meteoCondition(daily.weather_code?.[index]).description,
      icon: null,
    }));

    return {
      source: "Open-Meteo",
      location: meteoLocation(lat, lon, label),
      fetchedAt: new Date(now()).toISOString(),
      daily: rows.slice(0, 5),
      note: "Forecasts are model estimates from Open-Meteo and can change. Current conditions are observations.",
    };
  }

  async function meteoFetch(path, params) {
    const url = new URL(path, openMeteoBaseUrl);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    return callMeteo(url.toString());
  }

  function normalizeLocation(data, fallbackLabel) {
    const cityName = data.name || fallbackLabel;
    const country = data.sys?.country || null;
    return {
      name: cityName,
      label: country ? `${cityName}, ${country}` : cityName,
      country,
      lat: data.coord?.lat ?? null,
      lon: data.coord?.lon ?? null,
    };
  }

  function buildCurrent(data) {
    const description = data.weather?.[0]?.description || "";
    const windSpeed = data.wind?.speed ?? null;
    const isSevere =
      SEVERE_KEYWORDS.some((k) => description.toLowerCase().includes(k)) ||
      (windSpeed !== null && windSpeed > 17);

    return {
      source: "OpenWeatherMap",
      location: normalizeLocation(data, "Selected location"),
      observedAt: data.dt ? new Date(data.dt * 1000).toISOString() : null,
      fetchedAt: new Date(now()).toISOString(),
      temperatureC: round(data.main?.temp),
      feelsLikeC: round(data.main?.feels_like),
      minTempC: round(data.main?.temp_min),
      maxTempC: round(data.main?.temp_max),
      humidityPct: data.main?.humidity ?? null,
      pressureHpa: data.main?.pressure ?? null,
      windSpeedMs: round(windSpeed),
      windDirectionDeg: data.wind?.deg ?? null,
      cloudCoverPct: data.clouds?.all ?? null,
      visibilityM: data.visibility ?? null,
      rainfallLastHourMm: round(data.rain?.["1h"], 2),
      rainfallLast3hMm: round(data.rain?.["3h"], 2),
      condition: {
        main: data.weather?.[0]?.main || null,
        description,
        icon: data.weather?.[0]?.icon || null,
      },
      sunrise: data.sys?.sunrise ? new Date(data.sys.sunrise * 1000).toISOString() : null,
      sunset: data.sys?.sunset ? new Date(data.sys.sunset * 1000).toISOString() : null,
      isSevere,
    };
  }

  function dailyForecast(entries) {
    const days = new Map();
    for (const entry of entries) {
      const date = entry.dt_txt?.slice(0, 10);
      if (!date) continue;
      const bucket = days.get(date) || {
        date,
        minTempC: Infinity,
        maxTempC: -Infinity,
        humidity: [],
        pop: 0,
        rainfallMm: 0,
        descriptions: [],
        icons: [],
      };
      bucket.minTempC = Math.min(bucket.minTempC, entry.main.temp_min);
      bucket.maxTempC = Math.max(bucket.maxTempC, entry.main.temp_max);
      bucket.humidity.push(entry.main.humidity);
      bucket.pop = Math.max(bucket.pop, entry.pop || 0);
      bucket.rainfallMm += entry.rain?.["3h"] || 0;
      if (entry.dt_txt.endsWith("12:00:00") || bucket.descriptions.length === 0) {
        bucket.descriptions.unshift(entry.weather?.[0]?.description || "");
        bucket.icons.unshift(entry.weather?.[0]?.icon || "");
      }
      days.set(date, bucket);
    }

    return [...days.values()].map((b) => ({
      date: b.date,
      minTempC: round(b.minTempC),
      maxTempC: round(b.maxTempC),
      avgHumidityPct: Math.round(b.humidity.reduce((a, c) => a + c, 0) / Math.max(1, b.humidity.length)),
      rainChancePct: Math.round(b.pop * 100),
      rainfallMm: round(b.rainfallMm, 2),
      description: b.descriptions[0] || "",
      icon: b.icons[0] || null,
    }));
  }

  async function getCurrent(lat, lon, { label = null } = {}) {
    const key = `current:${lat.toFixed(2)},${lon.toFixed(2)}`;
    const cached = readCache(key);
    if (cached) return { ...cached.payload, cached: true };

    let payload;
    if (apiKey) {
      const data = await call("/data/2.5/weather", { lat, lon, units: "metric" });
      payload = buildCurrent(data);
    } else {
      const data = await meteoFetch("/v1/forecast", {
        latitude: lat,
        longitude: lon,
        current:
          "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m",
        daily: "temperature_2m_max,temperature_2m_min,sunrise,sunset",
        wind_speed_unit: "ms",
        timeformat: "unixtime",
        timezone: "auto",
        forecast_days: 1,
      });
      payload = buildMeteoCurrent(data, { lat, lon, label });
    }

    writeCache(key, payload, currentTtlMs);
    return { ...payload, cached: false };
  }

  async function getForecast(lat, lon, { label = null } = {}) {
    const key = `forecast:${lat.toFixed(2)},${lon.toFixed(2)}`;
    const cached = readCache(key);
    if (cached) return { ...cached.payload, cached: true };

    if (!apiKey) {
      const data = await meteoFetch("/v1/forecast", {
        latitude: lat,
        longitude: lon,
        daily:
          "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max",
        wind_speed_unit: "ms",
        timeformat: "unixtime",
        timezone: "auto",
        forecast_days: 6,
      });
      const meteo = buildMeteoForecast(data, { lat, lon, label });
      writeCache(key, meteo, forecastTtlMs);
      return { ...meteo, cached: false };
    }

    const data = await call("/data/2.5/forecast", { lat, lon, units: "metric" });
    const payload = {
      source: "OpenWeatherMap",
      location: normalizeLocation(data.city
        ? { name: data.city.name, sys: { country: data.city.country }, coord: data.city.coord }
        : {}, "Selected location"),
      fetchedAt: new Date(now()).toISOString(),
      daily: dailyForecast(data.list || []).slice(0, 5),
      note: "Forecasts are estimates from OpenWeatherMap and can change. Current conditions are observations.",
    };
    writeCache(key, payload, forecastTtlMs);
    return { ...payload, cached: false };
  }

  async function searchLocations(query) {
    if (!apiKey) {
      const url = new URL("/v1/search", openMeteoGeocodingUrl);
      url.searchParams.set("name", query);
      url.searchParams.set("count", "5");
      url.searchParams.set("language", "en");
      url.searchParams.set("format", "json");
      const data = await callMeteo(url.toString());
      return (data.results || []).map((r) => ({
        name: r.name,
        state: r.admin1 || null,
        country: r.country_code || null,
        lat: r.latitude,
        lon: r.longitude,
        label: [r.name, r.admin1, r.country_code].filter(Boolean).join(", "),
      }));
    }

    const results = await call("/geo/1.0/direct", { q: query, limit: 5 });
    return results.map((r) => ({
      name: r.name,
      state: r.state || null,
      country: r.country || null,
      lat: r.lat,
      lon: r.lon,
      label: [r.name, r.state, r.country].filter(Boolean).join(", "),
    }));
  }

  async function reverseGeocode(lat, lon) {
    // OpenWeatherMap reverse geocoding when its key is configured.
    if (apiKey) {
      try {
        const results = await call("/geo/1.0/reverse", { lat, lon, limit: 1 });
        if (results.length) {
          const r = results[0];
          return {
            name: r.name,
            state: r.state || null,
            district: null,
            country: r.country || null,
            lat: r.lat,
            lon: r.lon,
            label: [r.name, r.state, r.country].filter(Boolean).join(", "),
            source: "OpenWeatherMap",
          };
        }
      } catch {
        // Fall through to the keyless lookup rather than failing the whole request.
      }
    }

    // Keyless fallback (BigDataCloud, no API key): names the state, district and locality so the
    // profile form can fill itself in. Returns null when nothing usable comes back.
    try {
      const url = new URL(reverseGeocodeUrl);
      url.searchParams.set("latitude", String(lat));
      url.searchParams.set("longitude", String(lon));
      url.searchParams.set("localityLanguage", "en");
      const response = await fetchImpl(url.toString(), { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) return null;
      const data = await response.json();
      const state = data.principalSubdivision || null;
      const district = data.city || null;
      const name = data.locality || data.city || state;
      if (!name && !state) return null;
      return {
        name,
        state,
        district,
        country: data.countryCode || null,
        lat,
        lon,
        label: [name, state].filter(Boolean).join(", "),
        source: "BigDataCloud",
      };
    } catch {
      return null;
    }
  }

  /**
   * Cautious, rule-based guidance derived from real observations.
   * Deliberately avoids pesticide/dosage advice - that needs agronomist input.
   */
  function buildGuidance(current, forecast) {
    const guidance = [];
    const rain3h = current?.rainfallLast3hMm || 0;
    const rain1h = current?.rainfallLastHourMm || 0;
    const wind = current?.windSpeedMs || 0;
    const temp = current?.temperatureC;
    const humidity = current?.humidityPct;
    const today = forecast?.daily?.[0];
    const upcomingRain = (forecast?.daily || [])
      .slice(0, 3)
      .reduce((sum, d) => sum + (d.rainfallMm || 0), 0);
    const maxPop = Math.max(0, ...(forecast?.daily || []).map((d) => d.rainChancePct || 0));

    if (rain1h > 0 || rain3h > 0) {
      guidance.push({
        topic: "Irrigation",
        level: "info",
        text: `Rain is being recorded right now (${rain3h || rain1h} mm in the last few hours). Consider postponing irrigation and re-check soil moisture first.`,
      });
    } else if (upcomingRain > 5 || maxPop >= 60) {
      guidance.push({
        topic: "Irrigation",
        level: "info",
        text: `Rain is likely within the next few days (up to ${maxPop}% chance, about ${upcomingRain.toFixed(1)} mm forecast). You may delay irrigation, but confirm with your own soil moisture reading.`,
      });
    } else {
      guidance.push({
        topic: "Irrigation",
        level: "info",
        text: "No significant rain is indicated in the current forecast. Check soil moisture at root depth before irrigating; avoid a fixed schedule.",
      });
    }

    if (temp !== null && temp >= 38) {
      guidance.push({
        topic: "Heat stress",
        level: "warning",
        text: `Very high temperature (${temp}°C). Irrigate in the early morning or evening, mulch where possible, and watch young plants for wilting.`,
      });
    } else if (temp !== null && temp <= 8) {
      guidance.push({
        topic: "Cold stress",
        level: "warning",
        text: `Low temperature (${temp}°C) can slow germination and damage sensitive crops. Protect nurseries and avoid late-evening irrigation.`,
      });
    }

    if (wind >= 10) {
      guidance.push({
        topic: "Wind",
        level: "warning",
        text: `Strong wind (${wind} m/s). Avoid spraying (drift risk) and secure shade nets, trellises and young plants.`,
      });
    }

    if (humidity !== null && humidity >= 85 && (temp ?? 0) >= 20 && (temp ?? 0) <= 32) {
      guidance.push({
        topic: "Disease risk",
        level: "caution",
        text: "Warm, very humid conditions favour fungal leaf diseases. Inspect crops closely; if you see spreading lesions, consult your local agricultural extension officer before applying any fungicide.",
      });
    }

    if (current?.isSevere) {
      guidance.push({
        topic: "Severe weather",
        level: "warning",
        text: "Severe conditions are being reported near your location. Follow official India Meteorological Department / local agricultural advisories and secure equipment and livestock.",
      });
    }

    if (today) {
      guidance.push({
        topic: "Today's outlook",
        level: "info",
        text: `Forecast for ${today.date}: ${today.minTempC}–${today.maxTempC}°C, rain chance ${today.rainChancePct}%. Treat this as a forecast, not a guarantee.`,
      });
    }

    guidance.push({
      topic: "Reminder",
      level: "note",
      text: "This guidance is generated from weather data using general rules. It is not an expert agronomic recommendation and does not include pesticide or fertiliser dosage advice.",
    });

    return guidance;
  }

  return {
    getCurrent,
    getForecast,
    searchLocations,
    reverseGeocode,
    buildGuidance,
    provider: apiKey ? "openweathermap" : "open-meteo",
    isConfigured: () => true,
  };
}

module.exports = { createWeatherService, SEVERE_KEYWORDS };
