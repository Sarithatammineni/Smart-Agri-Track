const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { buildTestContext, startServer, createClient } = require("./helpers");
const { createWeatherService } = require("../src/services/weather");
const { DatabaseSync } = require("node:sqlite");
const { migrate } = require("../src/db");

let server;
let client;

before(async () => {
  const ctx = buildTestContext();
  const started = await startServer(ctx.app);
  server = started.server;
  client = createClient(started.baseUrl);
});

after(() => {
  server.close();
});

function jsonResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  };
}

function weatherDb() {
  const db = new DatabaseSync(":memory:");
  migrate(db);
  return db;
}

test("weather endpoint returns current conditions, forecast and cautious guidance", async () => {
  const res = await client.get("/api/weather?lat=16.3&lon=80.45");
  assert.equal(res.status, 200);
  assert.equal(res.body.current.temperatureC, 31.4);
  assert.ok(res.body.current.observedAt, "an observation timestamp is included");
  assert.equal(res.body.current.location.label, "Guntur, IN");
  assert.equal(res.body.forecast.daily.length, 1);
  assert.ok(Array.isArray(res.body.guidance));
  assert.match(res.body.note, /forecast/i);
});

test("weather rejects missing or invalid coordinates", async () => {
  assert.equal((await client.get("/api/weather?lat=16.3")).status, 400);
  assert.equal((await client.get("/api/weather?lat=120&lon=80")).status, 400);
  assert.equal((await client.get("/api/weather?lat=abc&lon=80")).status, 400);
});

test("location search validates the query and returns matches", async () => {
  assert.equal((await client.get("/api/weather/search?q=a")).status, 400);
  const res = await client.get("/api/weather/search?q=Guntur");
  assert.equal(res.status, 200);
  assert.ok(res.body.results.length >= 1);
});

test("without an OpenWeather key the keyless Open-Meteo provider is used", async () => {
  const db = weatherDb();
  const urls = [];
  const service = createWeatherService({
    apiKey: null,
    db,
    fetchImpl: async (url) => {
      urls.push(url);
      return jsonResponse(200, {
        timezone: "Asia/Kolkata",
        current: {
          time: 1793512800,
          temperature_2m: 31.4,
          relative_humidity_2m: 62,
          apparent_temperature: 34.1,
          precipitation: 0,
          weather_code: 2,
          cloud_cover: 40,
          pressure_msl: 1008.2,
          wind_speed_10m: 3.4,
          wind_direction_10m: 210,
        },
        daily: {
          temperature_2m_max: [33.2],
          temperature_2m_min: [24.6],
          sunrise: [1793468400],
          sunset: [1793511600],
        },
      });
    },
  });

  const current = await service.getCurrent(16.3, 80.45, { label: "Guntur, IN" });
  assert.match(urls[0], /api\.open-meteo\.com/);
  assert.equal(current.source, "Open-Meteo");
  assert.equal(current.temperatureC, 31.4);
  assert.equal(current.location.label, "Guntur, IN");
  assert.equal(current.condition.description, "partly cloudy");
  assert.equal(service.provider, "open-meteo");
  db.close();
});

test("a failing keyless provider still produces an explicit error, never invented weather", async () => {
  const db = weatherDb();
  const service = createWeatherService({
    apiKey: null,
    db,
    fetchImpl: async () => jsonResponse(503, { error: true }),
  });
  await assert.rejects(
    () => service.getCurrent(16.3, 80.45),
    (err) => err.status === 503 && err.details.code === "weather_provider_error"
  );
  db.close();
});

test("keyless forecast and location search use Open-Meteo endpoints", async () => {
  const db = weatherDb();
  const urls = [];
  const service = createWeatherService({
    apiKey: null,
    db,
    fetchImpl: async (url) => {
      urls.push(url);
      if (String(url).includes("geocoding")) {
        return jsonResponse(200, {
          results: [{ name: "Guntur", admin1: "Andhra Pradesh", country_code: "IN", latitude: 16.3, longitude: 80.45 }],
        });
      }
      return jsonResponse(200, {
        timezone: "Asia/Kolkata",
        daily: {
          time: [1793467800, 1793554200],
          weather_code: [2, 61],
          temperature_2m_max: [33, 31],
          temperature_2m_min: [24, 23],
          precipitation_sum: [0, 6.4],
          precipitation_probability_max: [10, 80],
        },
      });
    },
  });

  const forecast = await service.getForecast(16.3, 80.45, { label: "Guntur" });
  assert.match(urls[0], /api\.open-meteo\.com/);
  assert.equal(forecast.daily.length, 2);
  assert.equal(forecast.daily[1].rainChancePct, 80);
  assert.equal(forecast.daily[1].rainfallMm, 6.4);
  assert.equal(forecast.daily[1].description, "slight rain");

  const places = await service.searchLocations("Guntur");
  assert.match(urls[1], /geocoding-api\.open-meteo\.com/);
  assert.equal(places[0].label, "Guntur, Andhra Pradesh, IN");
  db.close();
});

test("current weather is cached within the TTL", async () => {
  const db = weatherDb();
  let calls = 0;
  const service = createWeatherService({
    apiKey: "test-key",
    db,
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse(200, {
        name: "Guntur",
        sys: { country: "IN" },
        coord: { lat: 16.3, lon: 80.45 },
        dt: 1700000000,
        main: { temp: 30, feels_like: 33, humidity: 70, pressure: 1005, temp_min: 25, temp_max: 34 },
        wind: { speed: 3 },
        clouds: { all: 20 },
        weather: [{ main: "Clear", description: "clear sky", icon: "01d" }],
      });
    },
  });

  const first = await service.getCurrent(16.3, 80.45);
  const second = await service.getCurrent(16.3, 80.45);
  assert.equal(calls, 1, "second call served from cache");
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  db.close();
});

test("provider failures map to clear errors (invalid key, rate limit, timeout)", async () => {
  const cases = [
    { response: jsonResponse(401, { message: "Invalid API key" }), code: "weather_invalid_key" },
    { response: jsonResponse(429, { message: "rate limited" }), code: "weather_rate_limited" },
    { throws: Object.assign(new Error("timeout"), { name: "TimeoutError" }), code: "weather_timeout" },
    { throws: new Error("network down"), code: "weather_unreachable" },
  ];

  for (const item of cases) {
    const db = weatherDb();
    const service = createWeatherService({
      apiKey: "test-key",
      db,
      fetchImpl: async () => {
        if (item.throws) throw item.throws;
        return item.response;
      },
    });
    await assert.rejects(
      () => service.getCurrent(16.3, 80.45),
      (err) => err.status >= 400 && err.details?.code === item.code,
      item.code
    );
    db.close();
  }
});

test("forecast entries are aggregated into daily summaries", async () => {
  const db = weatherDb();
  const service = createWeatherService({
    apiKey: "test-key",
    db,
    fetchImpl: async () =>
      jsonResponse(200, {
        city: { name: "Guntur", country: "IN", coord: { lat: 16.3, lon: 80.45 } },
        list: [
          {
            dt_txt: "2026-10-29 09:00:00",
            main: { temp_min: 24, temp_max: 30, humidity: 70 },
            pop: 0.2,
            rain: { "3h": 1 },
            weather: [{ description: "light rain", icon: "10d" }],
          },
          {
            dt_txt: "2026-10-29 12:00:00",
            main: { temp_min: 26, temp_max: 32, humidity: 60 },
            pop: 0.7,
            rain: { "3h": 4 },
            weather: [{ description: "moderate rain", icon: "10d" }],
          },
        ],
      }),
  });

  const forecast = await service.getForecast(16.3, 80.45);
  assert.equal(forecast.daily.length, 1);
  assert.equal(forecast.daily[0].minTempC, 24);
  assert.equal(forecast.daily[0].maxTempC, 32);
  assert.equal(forecast.daily[0].rainChancePct, 70);
  assert.equal(forecast.daily[0].rainfallMm, 5);
  assert.match(forecast.daily[0].description, /moderate rain/);
  db.close();
});

test("guidance warns about heat and wind but never suggests chemical doses", () => {
  const db = weatherDb();
  const service = createWeatherService({ apiKey: "test-key", db });
  const guidance = service.buildGuidance(
    {
      temperatureC: 41,
      humidityPct: 40,
      windSpeedMs: 14,
      rainfallLastHourMm: 0,
      rainfallLast3hMm: 0,
      isSevere: false,
      condition: { description: "clear sky" },
    },
    { daily: [{ date: "2026-10-29", minTempC: 30, maxTempC: 42, rainChancePct: 5, rainfallMm: 0 }] }
  );

  const topics = guidance.map((g) => g.topic);
  assert.ok(topics.includes("Heat stress"));
  assert.ok(topics.includes("Wind"));
  assert.ok(topics.includes("Reminder"));
  assert.ok(!/ml per litre|gram per litre|dose/i.test(JSON.stringify(guidance)));
  db.close();
});

test("reverse geocoding works without an OpenWeather key", async () => {
  const urls = [];
  const service = createWeatherService({
    apiKey: null,
    fetchImpl: async (url) => {
      urls.push(String(url));
      return jsonResponse(200, {
        city: "Guntur",
        locality: "Guntur",
        principalSubdivision: "Andhra Pradesh",
        countryCode: "IN",
      });
    },
  });

  const place = await service.reverseGeocode(16.3, 80.45);
  assert.equal(place.state, "Andhra Pradesh");
  assert.equal(place.district, "Guntur");
  assert.equal(place.label, "Guntur, Andhra Pradesh");
  assert.match(urls[0], /bigdatacloud/);
});

test("reverse geocoding returns null instead of guessing when the lookup fails", async () => {
  const service = createWeatherService({
    apiKey: null,
    fetchImpl: async () => jsonResponse(503, {}),
  });
  assert.equal(await service.reverseGeocode(16.3, 80.45), null);
});
