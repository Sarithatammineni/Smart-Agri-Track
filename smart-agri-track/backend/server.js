require("dotenv").config();

const { config } = require("./src/config");
const { openDatabase } = require("./src/db");
const { seedDatabase, ensureAdmin } = require("./src/db/seed");
const { createApp } = require("./src/app");
const { createWeatherScheduler } = require("./src/services/weatherScheduler");

const db = openDatabase(config.databasePath);

// Seed the sample catalog on first run so the marketplace is usable immediately.
const productCount = db.prepare("SELECT COUNT(*) AS n FROM products").get().n;
if (productCount === 0) {
  const result = seedDatabase(db);
  console.log(`[startup] seeded ${result.products} sample products across ${result.categories} categories`);
}

if (config.admin.email && config.admin.password) {
  const admin = ensureAdmin(db, {
    email: config.admin.email,
    password: config.admin.password,
    name: config.admin.name,
  });
  console.log(`[startup] admin account ${admin.email} ${admin.created ? "created" : "ready"}`);
}

for (const warning of config.warnings) {
  console.warn(`[config] ${warning}`);
}

const app = createApp({ db });
const server = app.listen(config.port, () => {
  // Log the bound port (not the configured one) so PORT=0 shows the real port.
  const { port } = server.address();
  console.log(`Smart Agri Track API listening on http://localhost:${port} (${config.env})`);
  console.log(
    `[config] weather=${config.weather.apiKey ? "configured" : "missing"} ` +
      `payments=${config.razorpay.keyId && config.razorpay.keySecret ? "configured" : "missing"} ` +
      `ml=${config.ml.url}`
  );
});

let scheduler = null;
if (config.scheduler.enabled) {
  const { weatherService, alertService } = app.locals.services;
  scheduler = createWeatherScheduler({ db, weatherService, alertService });
  scheduler.start();
}

function shutdown(signal) {
  console.log(`\n[shutdown] ${signal} received, closing server...`);
  if (scheduler) scheduler.stop();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
