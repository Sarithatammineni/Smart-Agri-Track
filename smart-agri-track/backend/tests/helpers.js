/**
 * Shared test harness: in-memory SQLite, seeded catalog, injected fake services.
 */
process.env.NODE_ENV = "test";

const crypto = require("crypto");
const { openDatabase, closeDatabase } = require("../src/db");
const { seedDatabase, ensureAdmin } = require("../src/db/seed");
const { createApp } = require("../src/app");
const { createRazorpayGateway, hmacHex } = require("../src/services/razorpayGateway");

const PAYMENT_SECRET = "test_key_secret";
const WEBHOOK_SECRET = "whsec_test_secret";

const VALID_SOIL = {
  N: 90,
  P: 42,
  K: 43,
  temperature: 20.88,
  humidity: 82,
  ph: 6.5,
  rainfall: 202.94,
};

function createFakeMlClient() {
  return {
    async predict(inputs) {
      return {
        modelName: "random_forest",
        modelVersion: "test-model",
        candidates: [
          { crop: "rice", confidence: 0.95, rank: 1 },
          { crop: "jute", confidence: 0.03, rank: 2 },
          { crop: "banana", confidence: 0.01, rank: 3 },
        ],
        inputs,
        topFactors: [
          { feature: "N", impact: 0.65, value: inputs.N, datasetMedian: 37 },
          { feature: "rainfall", impact: 0.63, value: inputs.rainfall, datasetMedian: 94.8 },
        ],
        featureImportance: { "Rainfall": 0.24, "Nitrogen (N)": 0.2 },
        metrics: { accuracy: 0.9932, macro_f1: 0.9932 },
        limitations: ["Synthetic evaluation only", "No soil test integration", "No regional adjustment"],
        disclaimer: "Confidence is a model score, not a guarantee.",
      };
    },
    async info() {
      return { modelName: "random_forest", modelVersion: "test-model", metrics: { accuracy: 0.9932 } };
    },
    async health() {
      return { status: "ok" };
    },
  };
}

function createFakeWeatherService() {
  const current = {
    source: "OpenWeatherMap",
    location: { name: "Guntur", label: "Guntur, IN", country: "IN", lat: 16.3, lon: 80.45 },
    observedAt: "2026-10-29T06:00:00.000Z",
    fetchedAt: "2026-10-29T06:01:00.000Z",
    temperatureC: 31.4,
    feelsLikeC: 34.1,
    humidityPct: 68,
    windSpeedMs: 3.2,
    rainfallLastHourMm: 0,
    rainfallLast3hMm: 0,
    condition: { main: "Clouds", description: "scattered clouds", icon: "03d" },
    isSevere: false,
  };
  const forecast = {
    location: current.location,
    fetchedAt: current.fetchedAt,
    daily: [
      {
        date: "2026-10-29",
        minTempC: 24,
        maxTempC: 32,
        avgHumidityPct: 70,
        rainChancePct: 40,
        rainfallMm: 2.1,
        description: "light rain",
        icon: "10d",
      },
    ],
  };
  return {
    isConfigured: () => true,
    getCurrent: async () => current,
    getForecast: async () => forecast,
    searchLocations: async (q) => [{ label: `${q}, IN`, name: q, country: "IN", lat: 16, lon: 80 }],
    reverseGeocode: async () => ({ label: "Guntur, IN", name: "Guntur", country: "IN", lat: 16, lon: 80 }),
    buildGuidance: () => [
      { topic: "Irrigation", level: "info", text: "No significant rain indicated." },
      { topic: "Reminder", level: "note", text: "General guidance only." },
    ],
  };
}

function createTestGateway() {
  const gateway = createRazorpayGateway({
    keyId: "rzp_test_fakeKey",
    keySecret: PAYMENT_SECRET,
    webhookSecret: WEBHOOK_SECRET,
  });
  let counter = 0;
  gateway.createOrder = async ({ amountPaise }) => {
    counter += 1;
    return { id: `order_test_${counter}`, amount: amountPaise, currency: "INR", status: "created" };
  };
  gateway.refund = async ({ paymentId }) => ({ id: `rfnd_test_${paymentId}`, status: "processed" });
  return gateway;
}

function buildTestContext() {
  closeDatabase();
  const db = openDatabase(":memory:");
  seedDatabase(db);
  ensureAdmin(db, { email: "admin@example.com", password: "adminpassword123", name: "Test Admin" });

  const gateway = createTestGateway();
  const app = createApp({
    db,
    mlClient: createFakeMlClient(),
    weatherService: createFakeWeatherService(),
    gateway,
  });

  return { db, app, gateway };
}

async function startServer(app) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

function createClient(baseUrl) {
  async function request(method, path, { token, body, headers = {}, rawBody } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(rawBody ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: response.status, body: json, text, headers: response.headers };
  }

  return {
    get: (path, opts) => request("GET", path, opts),
    post: (path, body, opts = {}) => request("POST", path, { ...opts, body }),
    patch: (path, body, opts = {}) => request("PATCH", path, { ...opts, body }),
    delete: (path, opts) => request("DELETE", path, opts),
    request,
  };
}

async function signup(client, overrides = {}) {
  const email = overrides.email || `farmer${crypto.randomUUID().slice(0, 8)}@example.com`;
  const res = await client.post("/api/auth/signup", {
    name: overrides.name || "Test Farmer",
    email,
    password: overrides.password || "password123",
    phone: overrides.phone || "+919000000001",
  });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${res.text}`);
  return { ...res.body, email, password: overrides.password || "password123" };
}

async function login(client, email, password) {
  const res = await client.post("/api/auth/login", { email, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${res.text}`);
  return res.body;
}

async function addAddress(client, token, overrides = {}) {
  const res = await client.post(
    "/api/addresses",
    {
      recipientName: "Test Farmer",
      phone: "+919000000001",
      line1: "12 Farm Road",
      city: "Guntur",
      state: "Andhra Pradesh",
      pincode: "522001",
      isDefault: true,
      ...overrides,
    },
    { token }
  );
  if (res.status !== 201) throw new Error(`address failed: ${res.status} ${res.text}`);
  return res.body;
}

async function createOrderFlow(client, token, { productId = "prd-urea", quantity = 2 } = {}) {
  const address = await addAddress(client, token);
  const cart = await client.post("/api/cart/items", { productId, quantity }, { token });
  if (cart.status !== 201) throw new Error(`cart add failed: ${cart.status} ${cart.text}`);
  const order = await client.post("/api/orders", { addressId: address.id }, { token });
  if (order.status !== 201) throw new Error(`order failed: ${order.status} ${order.text}`);
  return { order: order.body.order, address };
}

function signWebhook(rawBody) {
  return hmacHex(rawBody, WEBHOOK_SECRET);
}

function signCheckout(orderId, paymentId) {
  return hmacHex(`${orderId}|${paymentId}`, PAYMENT_SECRET);
}

module.exports = {
  VALID_SOIL,
  PAYMENT_SECRET,
  WEBHOOK_SECRET,
  buildTestContext,
  startServer,
  createClient,
  signup,
  login,
  addAddress,
  createOrderFlow,
  signWebhook,
  signCheckout,
};
