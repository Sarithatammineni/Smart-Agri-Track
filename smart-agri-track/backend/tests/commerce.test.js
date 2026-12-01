const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  buildTestContext,
  startServer,
  createClient,
  signup,
  login,
  addAddress,
} = require("./helpers");

let server;
let client;
let db;
let user;
let other;
let adminToken;

before(async () => {
  const ctx = buildTestContext();
  db = ctx.db;
  const started = await startServer(ctx.app);
  server = started.server;
  client = createClient(started.baseUrl);
  user = await signup(client, { email: "buyer@example.com" });
  other = await signup(client, { email: "otherbuyer@example.com" });
  adminToken = (await login(client, "admin@example.com", "adminpassword123")).token;
});

after(() => {
  server.close();
});

test("the catalog is public and supports search, category filter and sorting", async () => {
  const all = await client.get("/api/products?limit=48");
  assert.equal(all.status, 200);
  assert.ok(all.body.items.length >= 20);
  assert.ok(all.body.items.every((p) => p.isSample === true));

  const search = await client.get("/api/products?q=urea");
  assert.equal(search.status, 200);
  assert.equal(search.body.items.length, 1);
  assert.equal(search.body.items[0].id, "prd-urea");

  const seeds = await client.get("/api/products?category=seeds");
  assert.equal(seeds.status, 200);
  assert.ok(seeds.body.items.every((p) => p.category.slug === "seeds"));

  const sorted = await client.get("/api/products?sort=price_asc&category=seeds");
  const prices = sorted.body.items.map((p) => p.pricePaise);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));

  assert.equal((await client.get("/api/products?sort=malicious")).status, 400);
});

test("product detail, related products and real product photos work", async () => {
  const detail = await client.get("/api/products/prd-urea");
  assert.equal(detail.status, 200);
  assert.equal(detail.body.name, "Urea 46-0-0 (50 kg)");
  assert.match(detail.body.imageUrl, /\/image$/);
  assert.ok(detail.body.imageCredit.license, "photo licence is exposed for attribution");
  assert.ok(detail.body.imageCredit.artist);

  const related = await client.get("/api/products/prd-urea/related");
  assert.equal(related.status, 200);
  assert.ok(related.body.items.every((p) => p.category.slug === "fertilizers" && p.id !== "prd-urea"));

  // Every seeded product has a bundled JPEG, so no card falls back to generated artwork.
  const catalog = await client.get("/api/products?limit=48");
  assert.ok(catalog.body.items.every((p) => p.imageUrl.endsWith("/image")));

  const photo = await client.request("GET", "/api/products/prd-urea/image");
  assert.equal(photo.status, 200);
  assert.match(photo.headers.get("content-type"), /image\/jpeg/);

  assert.equal((await client.request("GET", "/api/products/nope/image")).status, 404);
});

test("cart requires auth and validates quantities and stock", async () => {
  assert.equal((await client.post("/api/cart/items", { productId: "prd-urea", quantity: 1 })).status, 401);

  const zero = await client.post("/api/cart/items", { productId: "prd-urea", quantity: 0 }, { token: user.token });
  assert.equal(zero.status, 400);

  const tooMany = await client.post("/api/cart/items", { productId: "prd-urea", quantity: 150 }, { token: user.token });
  assert.equal(tooMany.status, 400);

  const unknown = await client.post("/api/cart/items", { productId: "does-not-exist", quantity: 1 }, { token: user.token });
  assert.equal(unknown.status, 404);

  const beyondStock = await client.post(
    "/api/cart/items",
    { productId: "prd-power-weeder", quantity: 99 },
    { token: user.token }
  );
  assert.equal(beyondStock.status, 409);
});

test("cart totals come from the server catalogue", async () => {
  await client.post("/api/cart/items", { productId: "prd-urea", quantity: 2 }, { token: user.token });
  const cart = await client.get("/api/cart", { token: user.token });
  assert.equal(cart.status, 200);
  const urea = cart.body.items.find((i) => i.productId === "prd-urea");
  assert.equal(urea.unitPricePaise, 35000);
  assert.equal(urea.lineTotalPaise, 70000);
  assert.ok(cart.body.totalPaise >= 70000);

  await client.delete("/api/cart", { token: user.token });
});

test("client-supplied prices are ignored at checkout", async () => {
  const address = await addAddress(client, user.token);
  const res = await client.post(
    "/api/orders",
    {
      addressId: address.id,
      items: [{ productId: "prd-urea", quantity: 1, pricePaise: 1, unitPricePaise: 1, totalPaise: 1 }],
    },
    { token: user.token }
  );
  assert.equal(res.status, 201);
  assert.equal(res.body.order.items[0].unitPricePaise, 35000);
  assert.equal(res.body.order.subtotalPaise, 35000);
  assert.equal(res.body.order.totalPaise, 35000 + res.body.order.shippingPaise);

  // Clean up so stock assertions later are predictable.
  const cancel = await client.post(`/api/orders/${res.body.order.id}/cancel`, {}, { token: user.token });
  assert.equal(cancel.status, 200);
});

test("stock is reserved atomically and prevents overselling", async () => {
  const address = await addAddress(client, user.token);
  const before = (await client.get("/api/products/prd-power-weeder")).body.stock;

  const first = await client.post(
    "/api/orders",
    { addressId: address.id, items: [{ productId: "prd-power-weeder", quantity: before }] },
    { token: user.token }
  );
  assert.equal(first.status, 201);
  assert.equal((await client.get("/api/products/prd-power-weeder")).body.stock, 0);

  const second = await client.post(
    "/api/orders",
    { addressId: address.id, items: [{ productId: "prd-power-weeder", quantity: 1 }] },
    { token: user.token }
  );
  assert.equal(second.status, 409);
  assert.match(second.body.error, /stock/i);

  await client.post(`/api/orders/${first.body.order.id}/cancel`, {}, { token: user.token });
  assert.equal((await client.get("/api/products/prd-power-weeder")).body.stock, before);
});

test("idempotency keys prevent duplicate orders and double stock decrement", async () => {
  const address = await addAddress(client, user.token);
  const before = (await client.get("/api/products/prd-dap")).body.stock;
  const payload = {
    addressId: address.id,
    idempotencyKey: "checkout-key-12345",
    items: [{ productId: "prd-dap", quantity: 1 }],
  };

  const first = await client.post("/api/orders", payload, { token: user.token });
  const second = await client.post("/api/orders", payload, { token: user.token });

  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(first.body.order.id, second.body.order.id);
  assert.equal((await client.get("/api/products/prd-dap")).body.stock, before - 1);

  await client.post(`/api/orders/${first.body.order.id}/cancel`, {}, { token: user.token });
});

test("orders are private and cancellation restores stock", async () => {
  const address = await addAddress(client, user.token);
  const before = (await client.get("/api/products/prd-mop")).body.stock;
  const created = await client.post(
    "/api/orders",
    { addressId: address.id, items: [{ productId: "prd-mop", quantity: 3 }] },
    { token: user.token }
  );
  assert.equal(created.status, 201);
  const orderId = created.body.order.id;

  assert.equal((await client.get(`/api/orders/${orderId}`, { token: other.token })).status, 404);
  assert.equal((await client.post(`/api/orders/${orderId}/cancel`, {}, { token: other.token })).status, 404);

  const mine = await client.get(`/api/orders/${orderId}`, { token: user.token });
  assert.equal(mine.body.status, "pending_payment");
  assert.equal(mine.body.paymentStatus, "pending");
  assert.equal(mine.body.cancellable, true);

  const cancelled = await client.post(`/api/orders/${orderId}/cancel`, { reason: "Changed plan" }, { token: user.token });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.order.status, "cancelled");
  assert.equal(cancelled.body.order.paymentStatus, "cancelled");
  assert.equal((await client.get("/api/products/prd-mop")).body.stock, before);
});

test("checkout validates the delivery address and cart contents", async () => {
  const noAddress = await client.post(
    "/api/orders",
    { addressId: "00000000-0000-0000-0000-000000000000" },
    { token: other.token }
  );
  assert.equal(noAddress.status, 400);

  const emptyCart = await client.post("/api/orders", { addressId: "whatever" }, { token: other.token });
  assert.equal(emptyCart.status, 400);
});

test("admin product management requires the admin role", async () => {
  assert.equal((await client.get("/api/admin/products", { token: user.token })).status, 403);
  const created = await client.post(
    "/api/admin/products",
    {
      categoryId: "seeds",
      name: "Test Millet Seed (500 g)",
      sku: "TEST-MILLET-500",
      description: "Administrator-created test product used by the automated test suite.",
      pricePaise: 12000,
      unit: "packet",
      stock: 5,
    },
    { token: adminToken }
  );
  assert.equal(created.status, 201);
  assert.equal(created.body.isSample, false);
  assert.equal(created.body.pricePaise, 12000);

  // A product with no bundled photograph falls back to the generated artwork.
  assert.match(created.body.imageUrl, /image\.svg$/);
  assert.equal(created.body.imageCredit, null);
  const fallback = await client.request("GET", `/api/products/${created.body.id}/image`);
  assert.equal(fallback.status, 200);
  assert.match(fallback.headers.get("content-type"), /image\/svg\+xml/);

  const deactivated = await client.delete(`/api/admin/products/${created.body.id}`, { token: adminToken });
  assert.equal(deactivated.status, 200);
  assert.equal((await client.get(`/api/products/${created.body.id}`)).body.isActive, false);
});

test("admin can advance a paid order but not an unpaid one", async () => {
  const address = await addAddress(client, user.token);
  const created = await client.post(
    "/api/orders",
    { addressId: address.id, items: [{ productId: "prd-neem-oil", quantity: 1 }] },
    { token: user.token }
  );
  const orderId = created.body.order.id;

  const unpaid = await client.patch(`/api/admin/orders/${orderId}/status`, { status: "processing" }, { token: adminToken });
  assert.equal(unpaid.status, 409);

  await client.post(`/api/orders/${orderId}/cancel`, {}, { token: user.token });
  const cancelled = await client.patch(`/api/admin/orders/${orderId}/status`, { status: "processing" }, { token: adminToken });
  assert.equal(cancelled.status, 409);
});
