const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const { config, weatherConfigured, razorpayConfigured } = require("./config");
const { openDatabase } = require("./db");
const { ApiError, asyncHandler } = require("./utils/errors");
const { ValidationError } = require("./utils/validate");
const { attachUser } = require("./middleware/auth");

const { createMlClient } = require("./services/mlClient");
const { createWeatherService } = require("./services/weather");
const { createRazorpayGateway } = require("./services/razorpayGateway");
const { createMarketPriceService } = require("./services/marketPrices");
const { createEmailService } = require("./services/email");
const { createAssistant } = require("./services/assistant");
const { createAlertService } = require("./services/alerts");

const { createAuthRouter } = require("./routes/auth");
const { createProfileRouter } = require("./routes/profile");
const { createSoilRouter } = require("./routes/soil");
const { createWeatherRouter } = require("./routes/weather");
const { createCropsRouter } = require("./routes/crops");
const { createProductsRouter } = require("./routes/products");
const { createCartRouter } = require("./routes/cart");
const { createOrdersRouter } = require("./routes/orders");
const { createPaymentsRouter } = require("./routes/payments");
const { createAdminRouter } = require("./routes/admin");
const { createAssistantRouter } = require("./routes/assistant");
const { createMarketRouter } = require("./routes/market");

/**
 * Builds the Express application. Services can be injected for tests:
 *   createApp({ db, mlClient, weatherService, gateway, emailService, assistant })
 */
function createApp(deps = {}) {
  const db = deps.db || openDatabase(config.databasePath);
  const mlClient = deps.mlClient || createMlClient();
  const weatherService = deps.weatherService || createWeatherService({ db });
  const gateway = deps.gateway || createRazorpayGateway(config.razorpay);
  const emailService = deps.emailService || createEmailService();
  const alertService = deps.alertService || createAlertService({ email: emailService });
  const assistant = deps.assistant || createAssistant();
  const marketService = deps.marketService || createMarketPriceService();

  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(
    helmet({
      contentSecurityPolicy: false, // this service serves JSON only; the SPA owns its CSP
      crossOriginResourcePolicy: { policy: "cross-origin" },
      hsts: config.isProduction ? undefined : false,
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.corsOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: false,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Idempotency-Key", "X-Razorpay-Signature"],
    })
  );

  if (config.env !== "test") {
    app.use((req, res, next) => {
      const started = Date.now();
      res.on("finish", () => {
        console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - started}ms`);
      });
      next();
    });
  }

  // The Razorpay webhook needs the exact raw body for signature verification,
  // so it is mounted before the JSON parser and parses its own body.
  const jsonParser = express.json({ limit: "100kb" });
  app.use((req, res, next) => {
    if (req.path === "/api/payments/webhook") return next();
    return jsonParser(req, res, next);
  });

  app.use(attachUser(db));

  const skipLimits = config.env === "test";
  const makeLimiter = (windowMs, limit, message) =>
    rateLimit({
      windowMs,
      limit,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      skip: () => skipLimits,
      message: { error: message },
    });

  const authLimiter = makeLimiter(15 * 60 * 1000, 40, "Too many authentication attempts. Try again later.");
  const weatherLimiter = makeLimiter(60 * 1000, 60, "Too many weather requests. Try again in a minute.");
  const marketLimiter = makeLimiter(60 * 1000, 30, "Too many market price requests. Try again in a minute.");
  const assistantLimiter = makeLimiter(60 * 1000, 30, "Too many assistant messages. Try again in a minute.");
  const paymentLimiter = makeLimiter(60 * 1000, 30, "Too many payment requests. Try again in a minute.");
  const writeLimiter = makeLimiter(60 * 1000, 120, "Too many requests. Please slow down.");

  // ---------- Public / shared ----------
  app.get("/", (_req, res) => {
    res.json({
      name: "Smart Agri Track API",
      version: "2.0.0",
      status: "running",
      docs: "See docs/API.md in the repository",
    });
  });

  app.get(
    "/api/health",
    asyncHandler(async (req, res) => {
      db.prepare("SELECT 1 AS ok").get();
      let ml = "unknown";
      if (req.query.deep === "1") {
        try {
          await mlClient.health();
          ml = "ok";
        } catch {
          ml = "unavailable";
        }
      }
      res.json({
        status: "ok",
        database: "ok",
        ml,
        weatherProvider: weatherConfigured() ? "openweathermap" : "open-meteo",
        paymentsConfigured: razorpayConfigured(),
        time: new Date().toISOString(),
      });
    })
  );

  app.use("/api/auth", authLimiter, createAuthRouter({ db, emailService }));
  app.use("/api/products", createProductsRouter({ db }));
  app.use("/api/crops", createCropsRouter());
  app.use("/api/market", marketLimiter, createMarketRouter({ marketService }));
  app.use("/api/weather", weatherLimiter, createWeatherRouter({ weatherService }));
  app.use("/api/assistant", assistantLimiter, createAssistantRouter({ assistant }));

  // ---------- Authenticated ----------
  const profile = createProfileRouter({ db });
  app.use("/api/profile", profile.router);
  app.use("/api/farms", writeLimiter, profile.farms);
  app.use("/api/addresses", writeLimiter, profile.addresses);

  app.use("/api/soil", writeLimiter, createSoilRouter({ db, mlClient }));
  app.use("/api/cart", writeLimiter, createCartRouter({ db }));
  app.use("/api/orders", writeLimiter, createOrdersRouter({ db }));
  app.use("/api/payments", paymentLimiter, createPaymentsRouter({ db, gateway }));

  // ---------- Admin ----------
  app.use(
    "/api/admin",
    writeLimiter,
    createAdminRouter({ db, gateway })
  );

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Endpoint not found." });
  });

  // ---------- Errors ----------
  app.use((err, _req, res, _next) => {
    if (err instanceof ValidationError || err?.name === "ValidationError") {
      return res.status(400).json({ error: err.message, details: err.details || null });
    }
    if (err instanceof ApiError) {
      return res.status(err.status).json({ error: err.message, details: err.details || null });
    }
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Malformed JSON body." });
    }
    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body is too large." });
    }
    if (String(err?.message || "").includes("UNIQUE constraint failed")) {
      return res.status(409).json({ error: "That record already exists." });
    }

    console.error("[error]", err);
    return res.status(500).json({ error: "Something went wrong on the server." });
  });

  app.locals.services = { db, mlClient, weatherService, gateway, emailService, alertService, assistant, marketService };
  return app;
}

module.exports = { createApp };
