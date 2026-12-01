const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { buildTestContext, startServer, createClient, signup, login } = require("./helpers");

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

test("security headers are present and x-powered-by is hidden", async () => {
  const res = await client.get("/api/health");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("x-powered-by"), null);
  assert.ok(res.headers.get("x-frame-options"));
});

test("CORS only allows configured origins", async () => {
  const allowed = await client.request("GET", "/api/products", {
    headers: { Origin: "http://localhost:5173" },
  });
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:5173");

  const blocked = await client.request("GET", "/api/products", {
    headers: { Origin: "http://evil.example" },
  });
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);
});

test("admin endpoints reject farmers and allow administrators", async () => {
  const farmer = await signup(client, { email: "farmer-security@example.com" });
  assert.equal((await client.get("/api/admin/stats", { token: farmer.token })).status, 403);

  const admin = await login(client, "admin@example.com", "adminpassword123");
  const stats = await client.get("/api/admin/stats", { token: admin.token });
  assert.equal(stats.status, 200);
  assert.ok(stats.body.products >= 20);
  assert.equal(typeof stats.body.revenuePaise, "number");

  const payments = await client.get("/api/admin/payments", { token: admin.token });
  assert.equal(payments.status, 200);
});

test("malformed JSON is rejected with 400 and no internal details", async () => {
  const res = await client.request("POST", "/api/auth/login", {
    rawBody: '{"email": "broken',
    headers: { "Content-Type": "application/json" },
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.error, "Malformed JSON body.");
});

test("unknown endpoints return a JSON 404", async () => {
  const res = await client.get("/api/does-not-exist");
  assert.equal(res.status, 404);
  assert.equal(res.body.error, "Endpoint not found.");
});

test("SQL-injection style input is treated as a normal string", async () => {
  const res = await client.post("/api/auth/login", {
    email: "x' OR '1'='1' --@example.com",
    password: "' OR 1=1 --",
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.token, undefined);
});

test("health never exposes secret values", async () => {
  const res = await client.get("/api/health?deep=1");
  const text = JSON.stringify(res.body);
  assert.equal(res.body.status, "ok");
  assert.ok(!text.includes("test_key_secret"));
  assert.ok(!text.includes("whsec_test_secret"));
});
