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

test("signup returns a token and never exposes the password hash", async () => {
  const res = await client.post("/api/auth/signup", {
    name: "Lakshmi",
    email: "lakshmi@example.com",
    password: "password123",
  });
  assert.equal(res.status, 201);
  assert.ok(res.body.token);
  assert.equal(res.body.user.email, "lakshmi@example.com");
  assert.equal(res.body.user.role, "farmer");
  assert.equal(res.body.user.password_hash, undefined);
  assert.equal(res.body.user.passwordHash, undefined);
});

test("signup rejects duplicate email, invalid email and short password", async () => {
  await signup(client, { email: "dup@example.com" });

  const duplicate = await client.post("/api/auth/signup", {
    name: "Someone",
    email: "dup@example.com",
    password: "password123",
  });
  assert.equal(duplicate.status, 409);

  const badEmail = await client.post("/api/auth/signup", {
    name: "Someone",
    email: "not-an-email",
    password: "password123",
  });
  assert.equal(badEmail.status, 400);

  const shortPassword = await client.post("/api/auth/signup", {
    name: "Someone",
    email: "short@example.com",
    password: "short",
  });
  assert.equal(shortPassword.status, 400);
});

test("a signup request cannot grant itself the admin role", async () => {
  const res = await client.post("/api/auth/signup", {
    name: "Sneaky",
    email: "sneaky@example.com",
    password: "password123",
    role: "admin",
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.role, "farmer");

  const adminAttempt = await client.get("/api/admin/stats", { token: res.body.token });
  assert.equal(adminAttempt.status, 403);
});

test("login works and wrong passwords are rejected", async () => {
  const user = await signup(client, { email: "login@example.com", password: "mypassword123" });
  const ok = await login(client, "login@example.com", "mypassword123");
  assert.ok(ok.token);

  const bad = await client.post("/api/auth/login", {
    email: "login@example.com",
    password: "wrongpassword",
  });
  assert.equal(bad.status, 401);
  assert.equal(bad.body.token, undefined);
  assert.ok(user.token);
});

test("protected endpoints require a token", async () => {
  assert.equal((await client.get("/api/profile")).status, 401);
  assert.equal((await client.get("/api/orders")).status, 401);
  assert.equal((await client.get("/api/cart")).status, 401);
  assert.equal((await client.get("/api/soil/history")).status, 401);
});

test("changing password invalidates old tokens", async () => {
  const user = await signup(client, { email: "rotate@example.com", password: "oldpassword123" });
  const change = await client.post(
    "/api/auth/change-password",
    { currentPassword: "oldpassword123", newPassword: "newpassword123" },
    { token: user.token }
  );
  assert.equal(change.status, 200);
  assert.ok(change.body.token);

  const oldToken = await client.get("/api/auth/me", { token: user.token });
  assert.equal(oldToken.status, 401);

  const newToken = await client.get("/api/auth/me", { token: change.body.token });
  assert.equal(newToken.status, 200);
});

test("password reset flow issues a single-use token", async () => {
  await signup(client, { email: "reset@example.com", password: "originalpass123" });

  const forgot = await client.post("/api/auth/forgot-password", { email: "reset@example.com" });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.body.devResetToken, "non-production returns a dev token when SMTP is unconfigured");

  const reset = await client.post("/api/auth/reset-password", {
    token: forgot.body.devResetToken,
    newPassword: "brandnewpass123",
  });
  assert.equal(reset.status, 200);

  assert.equal((await client.post("/api/auth/login", { email: "reset@example.com", password: "originalpass123" })).status, 401);
  assert.equal((await client.post("/api/auth/login", { email: "reset@example.com", password: "brandnewpass123" })).status, 200);

  const reuse = await client.post("/api/auth/reset-password", {
    token: forgot.body.devResetToken,
    newPassword: "anotherpass123",
  });
  assert.equal(reuse.status, 400);
});

test("forgot-password does not reveal whether an account exists", async () => {
  const known = await client.post("/api/auth/forgot-password", { email: "reset@example.com" });
  const unknown = await client.post("/api/auth/forgot-password", { email: "nobody@example.com" });
  assert.equal(known.body.message, unknown.body.message);
});

test("profile updates validate input", async () => {
  const user = await signup(client, { email: "profile@example.com" });
  const invalid = await client.patch("/api/auth/me", { name: "A" }, { token: user.token });
  assert.equal(invalid.status, 400);

  const ok = await client.patch(
    "/api/auth/me",
    { name: "Updated Name", phone: "+919000000009" },
    { token: user.token }
  );
  assert.equal(ok.status, 200);
  assert.equal(ok.body.name, "Updated Name");
});
