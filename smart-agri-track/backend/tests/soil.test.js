const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { buildTestContext, startServer, createClient, signup, VALID_SOIL } = require("./helpers");

let server;
let client;
let user;
let other;

before(async () => {
  const ctx = buildTestContext();
  const started = await startServer(ctx.app);
  server = started.server;
  client = createClient(started.baseUrl);
  user = await signup(client, { email: "soil@example.com" });
  other = await signup(client, { email: "other@example.com" });
});

after(() => {
  server.close();
});

test("valid soil inputs return a ranked prediction with explanation and crop info", async () => {
  const res = await client.post("/api/soil/analyze", VALID_SOIL, { token: user.token });
  assert.equal(res.status, 201);
  assert.equal(res.body.candidates[0].crop, "rice");
  assert.equal(res.body.candidates[0].confidence, 0.95);
  assert.equal(res.body.candidates.length, 3);
  assert.ok(res.body.candidates[0].info, "crop guide information is attached");
  assert.equal(res.body.model.name, "random_forest");
  assert.equal(res.body.topFactors.length, 2);
  assert.ok(res.body.disclaimer.includes("not a guarantee"));
  assert.equal(res.body.inputs.N, 90);
});

test("out-of-range soil values are rejected before the model is called", async () => {
  const cases = [
    { ...VALID_SOIL, ph: 15 },
    { ...VALID_SOIL, humidity: 140 },
    { ...VALID_SOIL, N: -5 },
    { ...VALID_SOIL, temperature: 90 },
    { ...VALID_SOIL, rainfall: 5000 },
  ];
  for (const payload of cases) {
    const res = await client.post("/api/soil/analyze", payload, { token: user.token });
    assert.equal(res.status, 400, JSON.stringify(payload));
  }
});

test("missing and non-numeric inputs are rejected with a field message", async () => {
  const payload = { ...VALID_SOIL };
  delete payload.P;
  const missing = await client.post("/api/soil/analyze", payload, { token: user.token });
  assert.equal(missing.status, 400);
  assert.match(missing.body.error, /Phosphorus/i);

  const nonNumeric = await client.post(
    "/api/soil/analyze",
    { ...VALID_SOIL, temperature: "hot" },
    { token: user.token }
  );
  assert.equal(nonNumeric.status, 400);
});

test("soil analysis requires authentication", async () => {
  const res = await client.post("/api/soil/analyze", VALID_SOIL);
  assert.equal(res.status, 401);
});

test("history is scoped to the signed-in user", async () => {
  await client.post("/api/soil/analyze", VALID_SOIL, { token: user.token });
  const mine = await client.get("/api/soil/history", { token: user.token });
  const theirs = await client.get("/api/soil/history", { token: other.token });

  assert.equal(mine.status, 200);
  assert.ok(mine.body.length >= 1);
  assert.equal(theirs.body.length, 0);

  const foreign = await client.get(`/api/soil/${mine.body[0].id}`, { token: other.token });
  assert.equal(foreign.status, 404);
});

test("comparison returns exactly the requested analyses", async () => {
  const first = await client.post("/api/soil/analyze", VALID_SOIL, { token: user.token });
  const second = await client.post(
    "/api/soil/analyze",
    { ...VALID_SOIL, N: 20, rainfall: 40, temperature: 30 },
    { token: user.token }
  );

  const compare = await client.post(
    "/api/soil/compare",
    { ids: [first.body.id, second.body.id] },
    { token: user.token }
  );
  assert.equal(compare.status, 200);
  assert.equal(compare.body.analyses.length, 2);

  const tooFew = await client.post("/api/soil/compare", { ids: [first.body.id] }, { token: user.token });
  assert.equal(tooFew.status, 400);
});

test("a user can delete only their own analysis", async () => {
  const created = await client.post("/api/soil/analyze", VALID_SOIL, { token: user.token });

  const foreignDelete = await client.delete(`/api/soil/${created.body.id}`, { token: other.token });
  assert.equal(foreignDelete.status, 404);

  const ownDelete = await client.delete(`/api/soil/${created.body.id}`, { token: user.token });
  assert.equal(ownDelete.status, 200);

  const gone = await client.get(`/api/soil/${created.body.id}`, { token: user.token });
  assert.equal(gone.status, 404);
});

test("ML service failure surfaces as 503, not a fabricated prediction", async () => {
  const { createApp } = require("../src/app");
  const { openDatabase } = require("../src/db");
  const { seedDatabase } = require("../src/db/seed");
  const { closeDatabase } = require("../src/db");
  closeDatabase();
  const db = openDatabase(":memory:");
  seedDatabase(db);
  const failingApp = createApp({
    db,
    mlClient: {
      predict: async () => {
        const { ApiError } = require("../src/utils/errors");
        throw ApiError.unavailable("ML is down", { code: "ml_unreachable" });
      },
      info: async () => ({}),
      health: async () => ({}),
    },
  });
  const started = await startServer(failingApp);
  const c = createClient(started.baseUrl);
  const created = await c.post("/api/auth/signup", {
    name: "ML Down",
    email: "mldown@example.com",
    password: "password123",
  });
  const res = await c.post("/api/soil/analyze", VALID_SOIL, { token: created.body.token });
  assert.equal(res.status, 503);
  assert.equal(res.body.details.code, "ml_unreachable");
  started.server.close();
});
