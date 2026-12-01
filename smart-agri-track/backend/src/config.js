/**
 * Central configuration + environment validation.
 *
 * Required in production: JWT_SECRET, CORS_ORIGINS, APP_BASE_URL.
 * Optional integrations (each feature degrades with an explicit error, never a fake success):
 *   OPENWEATHER_API_KEY  -> weather
 *   RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET -> payments
 *   SMTP_* / EMAIL_* -> transactional + alert email
 *   TWILIO_* -> SMS alerts
 */
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const NODE_ENV = process.env.NODE_ENV || "development";
const isProduction = NODE_ENV === "production";

const warnings = [];

function optional(name, fallback = null) {
  const value = process.env[name];
  return value === undefined || value === "" ? fallback : value;
}

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
  if (isProduction) {
    throw new Error(
      "JWT_SECRET must be set to at least 32 characters in production. See .env.example."
    );
  }
  jwtSecret = "dev-only-insecure-secret-do-not-use-in-production-0000";
  warnings.push(
    "JWT_SECRET is missing or too short; using an insecure development secret. Set JWT_SECRET in backend/.env."
  );
}

if (!process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_KEY_ID) {
  warnings.push("RAZORPAY_KEY_ID is set but RAZORPAY_KEY_SECRET is missing; payments stay disabled.");
}

const corsOrigins = (optional("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173") || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

// Tooling sometimes exports PORT=0 ("any free port"). Binding that silently moves the API to a
// random port, and the frontend proxy - which always talks to a fixed port - then fails on every
// request. Only accept a real port number here; anything else falls back to 5000 with a warning.
const DEFAULT_PORT = 5000;
const requestedPort = Number(optional("PORT", DEFAULT_PORT));
const portIsUsable = Number.isInteger(requestedPort) && requestedPort > 0 && requestedPort < 65536;
const port = portIsUsable ? requestedPort : DEFAULT_PORT;
if (!portIsUsable && process.env.PORT !== undefined) {
  warnings.push(
    `PORT="${process.env.PORT}" is not a usable port; the API will listen on ${DEFAULT_PORT} instead.`
  );
}

const config = {
  env: NODE_ENV,
  isProduction,
  port,
  appBaseUrl: optional("APP_BASE_URL", "http://localhost:5173"),
  corsOrigins,
  jwt: {
    secret: jwtSecret,
    expiresIn: optional("JWT_EXPIRES_IN", "7d"),
  },
  databasePath: optional(
    "DATABASE_PATH",
    path.join(__dirname, "..", "data", "agritrack.db")
  ),
  ml: {
    url: (optional("ML_SERVICE_URL", "http://127.0.0.1:8001") || "").replace(/\/$/, ""),
    timeoutMs: Number(optional("ML_TIMEOUT_MS", 10000)),
  },
  market: {
    // data.gov.in key (free: https://data.gov.in/user/register). Falls back to the
    // public sample key published by data.gov.in, which caps responses at 10 rows.
    apiKey: optional("DATAGOV_API_KEY"),
    baseUrl: optional("DATAGOV_BASE_URL", "https://api.data.gov.in/"),
    timeoutMs: Number(optional("MARKET_TIMEOUT_MS", 8000)),
    ttlMs: Number(optional("MARKET_CACHE_TTL_MS", 15 * 60 * 1000)),
    // Keyless live aggregate used only if the official feed is unavailable.
    publicFeedUrl: optional(
      "MARKET_PUBLIC_FEED_URL",
      "https://tgkagro.com/prices/live_prices.json"
    ),
  },
  weather: {
    // OPENWEATHER_API_KEY is optional: without it the service uses Open-Meteo, which needs no key
    // and is also a real provider. Adding the key switches to OpenWeatherMap.
    apiKey: optional("OPENWEATHER_API_KEY"),
    baseUrl: optional("OPENWEATHER_BASE_URL", "https://api.openweathermap.org"),
    openMeteoBaseUrl: optional("OPEN_METEO_BASE_URL", "https://api.open-meteo.com"),
    openMeteoGeocodingUrl: optional("OPEN_METEO_GEOCODING_URL", "https://geocoding-api.open-meteo.com"),
    currentTtlMs: Number(optional("WEATHER_CACHE_TTL_MS", 10 * 60 * 1000)),
    forecastTtlMs: Number(optional("FORECAST_CACHE_TTL_MS", 30 * 60 * 1000)),
    timeoutMs: Number(optional("WEATHER_TIMEOUT_MS", 8000)),
  },
  razorpay: {
    keyId: optional("RAZORPAY_KEY_ID"),
    keySecret: optional("RAZORPAY_KEY_SECRET"),
    webhookSecret: optional("RAZORPAY_WEBHOOK_SECRET"),
    currency: optional("RAZORPAY_CURRENCY", "INR"),
  },
  email: {
    host: optional("SMTP_HOST"),
    port: Number(optional("SMTP_PORT", 587)),
    secure: optional("SMTP_SECURE", "false") === "true",
    user: optional("SMTP_USER", optional("EMAIL_USER")),
    pass: optional("SMTP_PASS", optional("EMAIL_PASS")),
    from: optional("EMAIL_FROM", optional("EMAIL_USER")),
  },
  twilio: {
    sid: optional("TWILIO_SID"),
    authToken: optional("TWILIO_AUTH_TOKEN"),
    phone: optional("TWILIO_PHONE"),
  },
  scheduler: {
    enabled: optional("ENABLE_WEATHER_SCHEDULER", isProduction ? "true" : "false") === "true",
    cron: optional("WEATHER_SCHEDULER_CRON", "*/30 * * * *"),
  },
  admin: {
    email: optional("ADMIN_EMAIL"),
    password: optional("ADMIN_PASSWORD"),
    name: optional("ADMIN_NAME", "Administrator"),
  },
  shipping: {
    freeAbovePaise: Number(optional("FREE_SHIPPING_ABOVE_PAISE", 99900)),
    flatPaise: Number(optional("SHIPPING_FLAT_PAISE", 4900)),
  },
  warnings,
};

function razorpayConfigured() {
  return Boolean(config.razorpay.keyId && config.razorpay.keySecret);
}

function weatherConfigured() {
  return Boolean(config.weather.apiKey);
}

module.exports = { config, razorpayConfigured, weatherConfigured };
