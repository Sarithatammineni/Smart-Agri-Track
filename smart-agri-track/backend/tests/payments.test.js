const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  buildTestContext,
  startServer,
  createClient,
  signup,
  createOrderFlow,
  addAddress,
  signCheckout,
  signWebhook,
} = require("./helpers");

let server;
let client;
let user;
let other;
let address;

before(async () => {
  const ctx = buildTestContext();
  const started = await startServer(ctx.app);
  server = started.server;
  client = createClient(started.baseUrl);
  user = await signup(client, { email: "payer@example.com" });
  other = await signup(client, { email: "notpayer@example.com" });
  address = await addAddress(client, user.token);
});

after(() => {
  server.close();
});

async function newOrder(quantity = 2) {
  // One saved address is reused; each call creates a new cart + order.
  await client.post("/api/cart/items", { productId: "prd-urea", quantity }, { token: user.token });
  const res = await client.post("/api/orders", { addressId: address.id }, { token: user.token });
  assert.equal(res.status, 201, res.text);
  return res.body.order;
}

async function startPayment(orderId) {
  const res = await client.post(`/api/payments/order/${orderId}`, {}, { token: user.token });
  assert.equal(res.status, 200, res.text);
  return res.body;
}

test("payment order is created server-side with the authoritative amount", async () => {
  const order = await newOrder(2);
  const payment = await startPayment(order.id);
  assert.equal(payment.amountPaise, order.totalPaise);
  assert.equal(payment.currency, "INR");
  assert.match(payment.providerOrderId, /^order_test_/);
  assert.equal(payment.keyId, "rzp_test_fakeKey");
});

test("invalid signatures never mark an order paid", async () => {
  const order = await newOrder(1);
  const payment = await startPayment(order.id);

  const forged = await client.post(
    "/api/payments/verify",
    {
      razorpay_order_id: payment.providerOrderId,
      razorpay_payment_id: "pay_forged123",
      razorpay_signature: "0".repeat(64),
    },
    { token: user.token }
  );
  assert.equal(forged.status, 400);
  assert.match(forged.body.error, /signature/i);

  const status = await client.get(`/api/orders/${order.id}`, { token: user.token });
  assert.equal(status.body.paymentStatus, "pending");
  assert.equal(status.body.status, "pending_payment");
});

test("a valid signature marks the order paid exactly once", async () => {
  const order = await newOrder(2);
  const payment = await startPayment(order.id);
  const paymentId = "pay_valid123";
  const signature = signCheckout(payment.providerOrderId, paymentId);

  const verify = await client.post(
    "/api/payments/verify",
    {
      razorpay_order_id: payment.providerOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    },
    { token: user.token }
  );
  assert.equal(verify.status, 200);
  assert.equal(verify.body.order.paymentStatus, "paid");
  assert.equal(verify.body.order.status, "confirmed");
  assert.equal(verify.body.order.payment.signatureVerified, true);
  assert.equal(verify.body.duplicate, false);

  const repeat = await client.post(
    "/api/payments/verify",
    {
      razorpay_order_id: payment.providerOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    },
    { token: user.token }
  );
  assert.equal(repeat.status, 200);
  assert.equal(repeat.body.duplicate, true);
  assert.equal(repeat.body.order.paymentStatus, "paid");
});

test("another user cannot verify or inspect someone else's payment", async () => {
  const order = await newOrder(1);
  const payment = await startPayment(order.id);
  const signature = signCheckout(payment.providerOrderId, "pay_theirs123");

  const res = await client.post(
    "/api/payments/verify",
    {
      razorpay_order_id: payment.providerOrderId,
      razorpay_payment_id: "pay_theirs123",
      razorpay_signature: signature,
    },
    { token: other.token }
  );
  assert.equal(res.status, 404);

  assert.equal((await client.get(`/api/payments/status/${order.id}`, { token: other.token })).status, 404);
  assert.equal((await client.post(`/api/payments/order/${order.id}`, {}, { token: other.token })).status, 404);
});

test("unauthenticated payment calls are rejected", async () => {
  const order = await newOrder(1);
  assert.equal((await client.post(`/api/payments/order/${order.id}`, {})).status, 401);
  assert.equal((await client.post("/api/payments/verify", {})).status, 401);
});

test("an already paid order cannot create a second payment order", async () => {
  const order = await newOrder(1);
  const payment = await startPayment(order.id);
  const signature = signCheckout(payment.providerOrderId, "pay_paid123");
  await client.post(
    "/api/payments/verify",
    {
      razorpay_order_id: payment.providerOrderId,
      razorpay_payment_id: "pay_paid123",
      razorpay_signature: signature,
    },
    { token: user.token }
  );

  const again = await client.post(`/api/payments/order/${order.id}`, {}, { token: user.token });
  assert.equal(again.status, 409);
});

test("webhook signature verification, idempotency and amount checks", async () => {
  const order = await newOrder(2);
  const payment = await startPayment(order.id);

  const paymentId = "pay_webhook123";
  const event = {
    event_id: "evt_unique_1",
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: paymentId,
          order_id: payment.providerOrderId,
          amount: order.totalPaise,
          method: "upi",
          status: "captured",
        },
      },
    },
  };
  const body = JSON.stringify(event);

  const invalid = await client.post(
    "/api/payments/webhook",
    undefined,
    { rawBody: body, headers: { "Content-Type": "application/json", "X-Razorpay-Signature": "bad-signature" } }
  );
  assert.equal(invalid.status, 400);

  const valid = await client.post(
    "/api/payments/webhook",
    undefined,
    { rawBody: body, headers: { "Content-Type": "application/json", "X-Razorpay-Signature": signWebhook(body) } }
  );
  assert.equal(valid.status, 200);
  assert.equal(valid.body.status, "processed");

  const paidOrder = await client.get(`/api/orders/${order.id}`, { token: user.token });
  assert.equal(paidOrder.body.paymentStatus, "paid");
  assert.equal(paidOrder.body.payment.signatureVerified, true);

  const duplicate = await client.post(
    "/api/payments/webhook",
    undefined,
    { rawBody: body, headers: { "Content-Type": "application/json", "X-Razorpay-Signature": signWebhook(body) } }
  );
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.status, "duplicate");

  // A second, distinct event for the same payment must not double-process the order.
  const secondEvent = JSON.stringify({ ...event, event_id: "evt_unique_2" });
  const second = await client.post(
    "/api/payments/webhook",
    undefined,
    { rawBody: secondEvent, headers: { "Content-Type": "application/json", "X-Razorpay-Signature": signWebhook(secondEvent) } }
  );
  assert.equal(second.status, 200);
  assert.equal(second.body.status, "processed");
  assert.equal((await client.get(`/api/orders/${order.id}`, { token: user.token })).body.paymentStatus, "paid");
});

test("a webhook with a mismatched amount does not mark the order paid", async () => {
  const order = await newOrder(1);
  const payment = await startPayment(order.id);
  const event = {
    event_id: "evt_bad_amount",
    event: "payment.captured",
    payload: {
      payment: {
        entity: { id: "pay_bad_amount", order_id: payment.providerOrderId, amount: 100, method: "card" },
      },
    },
  };
  const body = JSON.stringify(event);
  const res = await client.post(
    "/api/payments/webhook",
    undefined,
    { rawBody: body, headers: { "Content-Type": "application/json", "X-Razorpay-Signature": signWebhook(body) } }
  );
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "recorded_with_error");

  const unchanged = await client.get(`/api/orders/${order.id}`, { token: user.token });
  assert.equal(unchanged.body.paymentStatus, "pending");
});

test("payment.failed webhook records the failure but keeps the order payable", async () => {
  const order = await newOrder(1);
  const payment = await startPayment(order.id);
  const event = {
    event_id: "evt_failed_1",
    event: "payment.failed",
    payload: {
      payment: {
        entity: {
          id: "pay_failed123",
          order_id: payment.providerOrderId,
          error_description: "Card declined by issuer",
        },
      },
    },
  };
  const body = JSON.stringify(event);
  const res = await client.post(
    "/api/payments/webhook",
    undefined,
    { rawBody: body, headers: { "Content-Type": "application/json", "X-Razorpay-Signature": signWebhook(body) } }
  );
  assert.equal(res.status, 200);

  const orderState = await client.get(`/api/orders/${order.id}`, { token: user.token });
  assert.equal(orderState.body.payment.status, "failed");
  assert.equal(orderState.body.payment.signed, undefined);
  assert.equal(orderState.body.paymentStatus, "pending");
  assert.equal(orderState.body.status, "pending_payment");
});

test("capabilities endpoint reports the live payment options without auth", async () => {
  const res = await client.get("/api/payments/capabilities");
  assert.equal(res.status, 200);
  assert.equal(res.body.configured, true);
  assert.equal(res.body.mode, "test");
  assert.deepEqual(
    res.body.methods.map((m) => m.id),
    ["upi", "card", "netbanking"]
  );
  assert.ok(res.body.upiApps.some((a) => a.id === "google_pay" && a.targetable === true));
  assert.ok(res.body.upiApps.some((a) => a.id === "paytm" && a.targetable === false));
});

test("the chosen method and UPI app are recorded on the payment", async () => {
  const order = await newOrder(1);
  const res = await client.post(
    `/api/payments/order/${order.id}`,
    { method: "upi", upiApp: "google_pay" },
    { token: user.token }
  );
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.requestedMethod, "upi");
  assert.equal(res.body.requestedUpiApp, "google_pay");
  assert.equal(res.body.upiAppTargetable, true);
  assert.equal(res.body.amountPaise, order.totalPaise);

  // The preference is stored, but the order is still unpaid until a signature is verified.
  const stored = await client.get(`/api/orders/${order.id}`, { token: user.token });
  assert.equal(stored.body.payment.requestedMethod, "upi");
  assert.equal(stored.body.payment.requestedUpiApp, "google_pay");
  assert.equal(stored.body.paymentStatus, "pending");
});

test("an unknown payment method or a UPI app without UPI is rejected", async () => {
  const order = await newOrder(1);

  const badMethod = await client.post(
    `/api/payments/order/${order.id}`,
    { method: "crypto" },
    { token: user.token }
  );
  assert.equal(badMethod.status, 400);
  assert.match(badMethod.body.error, /payment method/i);

  const badApp = await client.post(
    `/api/payments/order/${order.id}`,
    { method: "card", upiApp: "google_pay" },
    { token: user.token }
  );
  assert.equal(badApp.status, 400);

  const unknownApp = await client.post(
    `/api/payments/order/${order.id}`,
    { method: "upi", upiApp: "somebank" },
    { token: user.token }
  );
  assert.equal(unknownApp.status, 400);

  // None of the rejected attempts created a payment order.
  const stored = await client.get(`/api/orders/${order.id}`, { token: user.token });
  assert.equal(stored.body.payment, null);
});

test("payment status endpoint reflects the stored state", async () => {
  const order = await newOrder(1);
  const res = await client.get(`/api/payments/status/${order.id}`, { token: user.token });
  assert.equal(res.status, 200);
  assert.equal(res.body.orderId, order.id);
  assert.equal(res.body.paymentStatus, "pending");
  assert.equal(res.body.totalPaise, order.totalPaise);
});
