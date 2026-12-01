const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { buildTestContext, startServer, createClient } = require("./helpers");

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

test("assistant answers general knowledge questions without auth", async () => {
  const res = await client.post("/api/assistant", { message: "How do I take a soil sample for testing?" });
  assert.equal(res.status, 200);
  assert.match(res.body.reply, /soil/i);
  assert.ok(res.body.reply.length > 40);
});

test("assistant refuses specific chemical doses", async () => {
  const res = await client.post("/api/assistant", { message: "What is the exact dose of insecticide per litre for aphids?" });
  assert.equal(res.status, 200);
  assert.equal(res.body.safetyEscalation, true);
  assert.match(res.body.reply, /can't give a specific/i);
  assert.ok(!/\d+\s*(ml|gram|g)\b/i.test(res.body.reply), "no dosage figures in the reply");
});

test("assistant escalates disease questions to a local expert", async () => {
  const res = await client.post("/api/assistant", { message: "My tomato leaves have brown spots and are wilting" });
  assert.equal(res.status, 200);
  assert.equal(res.body.safetyEscalation, true);
  assert.match(res.body.reply, /KVK|extension officer/i);
});

test("assistant uses the supplied analysis context", async () => {
  const res = await client.post("/api/assistant", {
    message: "Tell me about my crop recommendation",
    context: {
      lastAnalysis: {
        topCrop: "rice",
        confidence: 0.95,
        inputs: { N: 90, P: 42, K: 43, temperature: 21, humidity: 82, ph: 6.5, rainfall: 203 },
      },
    },
  });
  assert.equal(res.status, 200);
  assert.match(res.body.reply, /rice/);
  assert.match(res.body.reply, /95%/);
  assert.match(res.body.reply, /not a guarantee/i);
});

test("assistant ignores unsafe or unknown context fields", async () => {
  const res = await client.post("/api/assistant", {
    message: "weather advice",
    context: { weather: { temperatureC: 31, humidityPct: 70, description: "clear", adminToken: "secret" }, role: "admin" },
  });
  assert.equal(res.status, 200);
  assert.match(res.body.reply, /31/);
  assert.ok(!res.body.reply.includes("secret"));
});

test("assistant falls back honestly instead of inventing an answer", async () => {
  const res = await client.post("/api/assistant", { message: "zkjq wplm qwrt" });
  assert.equal(res.status, 200);
  assert.match(res.body.reply, /don't have a reliable answer/i);
});

test("assistant validates the message", async () => {
  assert.equal((await client.post("/api/assistant", {})).status, 400);
  assert.equal((await client.post("/api/assistant", { message: "   " })).status, 400);
  assert.equal((await client.post("/api/assistant", { message: "x".repeat(700) })).status, 400);
});
