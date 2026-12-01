const express = require("express");
const crypto = require("crypto");
const { asyncHandler, ApiError } = require("../utils/errors");
const { requireAuth } = require("../middleware/auth");
const orderService = require("../services/orders");

// Methods exposed by the checkout step. Values match Razorpay's `prefill.method` codes.
const PAYMENT_METHODS = ["upi", "card", "netbanking"];
// UPI apps offered in the UI. Only the two slugs published by Razorpay can be targeted
// directly in Checkout (`apps: [...]`); the rest are offered through the default UPI list.
const UPI_APPS = ["google_pay", "phonepe", "paytm", "bhim", "any"];
const TARGETABLE_UPI_APPS = ["google_pay", "phonepe"];

/**
 * Razorpay payment flow (test mode by default - see docs/RAZORPAY.md).
 *
 * 1. Client asks for a payment order  -> server recomputes the amount from the DB order.
 * 2. Razorpay Checkout collects payment and returns three identifiers.
 * 3. Server verifies HMAC(order_id|payment_id, key_secret) before marking anything paid.
 * 4. Webhooks are verified against the raw body and processed idempotently.
 */
function createPaymentsRouter({ db, gateway, orderService: orders = orderService }) {
  const router = express.Router();

  // ---------- Webhook (public, raw body, signature verified) ----------
  router.post(
    "/webhook",
    express.raw({ type: "*/*", limit: "256kb" }),
    asyncHandler(async (req, res) => {
      const signature = req.headers["x-razorpay-signature"];
      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";

      if (!gateway.verifyWebhookSignature({ rawBody, signature })) {
        // 400 tells Razorpay the delivery failed; no state is changed.
        return res.status(400).json({ error: "Invalid webhook signature." });
      }

      let event;
      try {
        event = JSON.parse(rawBody);
      } catch {
        return res.status(400).json({ error: "Malformed webhook payload." });
      }

      const eventType = event.event || "unknown";
      const paymentEntity = event.payload?.payment?.entity || null;
      const providerEventId =
        event.event_id ||
        `${eventType}:${paymentEntity?.id || crypto.createHash("sha256").update(rawBody).digest("hex")}`;

      const existing = db
        .prepare("SELECT id FROM payment_webhook_events WHERE provider = 'razorpay' AND provider_event_id = ?")
        .get(providerEventId);
      if (existing) return res.json({ status: "duplicate", eventId: providerEventId });

      const eventRowId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO payment_webhook_events (id, provider, provider_event_id, event_type, payload, signature_verified)
         VALUES (?, 'razorpay', ?, ?, ?, 1)`
      ).run(eventRowId, providerEventId, eventType, rawBody);

      try {
        if (paymentEntity?.order_id) {
          if (eventType === "payment.captured" || eventType === "order.paid") {
            const order = orders.findOrderByProviderOrderId(db, paymentEntity.order_id);
            if (order) {
              orders.markPaid(db, order.id, {
                providerPaymentId: paymentEntity.id,
                providerOrderId: paymentEntity.order_id,
                amountPaise: Number(paymentEntity.amount),
                method: paymentEntity.method || null,
                signatureVerified: true,
              });
            }
          } else if (eventType === "payment.failed") {
            orders.markPaymentFailed(db, {
              providerOrderId: paymentEntity.order_id,
              reason: paymentEntity.error_description || "Payment failed at the provider",
            });
          }
        }
        db.prepare(
          "UPDATE payment_webhook_events SET status = 'processed', processed_at = ? WHERE id = ?"
        ).run(new Date().toISOString(), eventRowId);
      } catch (err) {
        db.prepare(
          "UPDATE payment_webhook_events SET status = 'failed', error = ?, processed_at = ? WHERE id = ?"
        ).run(err.message, new Date().toISOString(), eventRowId);
        // Returning 200 stops Razorpay retrying a payload we already recorded; the event row
        // keeps the error for reconciliation.
        return res.json({ status: "recorded_with_error", eventId: providerEventId });
      }

      res.json({ status: "processed", eventId: providerEventId });
    })
  );

  // GET /api/payments/capabilities - what the checkout can offer right now.
  // Public: the key id is already public, and the UI needs this before sign-in.
  router.get("/capabilities", (req, res) => {
    const configured = gateway.isConfigured();
    res.json({
      provider: gateway.name,
      configured,
      mode: configured && String(gateway.publicKeyId()).startsWith("rzp_test_") ? "test" : configured ? "live" : "unconfigured",
      methods: [
        {
          id: "upi",
          label: "UPI",
          description: "Google Pay, PhonePe, Paytm, BHIM or any UPI app. On a computer you scan a QR code instead.",
        },
        { id: "card", label: "Card", description: "Credit or debit card - Visa, Mastercard, RuPay or Amex." },
        { id: "netbanking", label: "Net banking", description: "Pay from your bank's internet banking account." },
      ],
      upiApps: [
        { id: "google_pay", label: "Google Pay", targetable: true },
        { id: "phonepe", label: "PhonePe", targetable: true },
        { id: "paytm", label: "Paytm", targetable: false },
        { id: "bhim", label: "BHIM", targetable: false },
        { id: "any", label: "Any UPI app", targetable: true },
      ],
    });
  });

  // ---------- Authenticated payment endpoints ----------
  router.use(requireAuth);

  // POST /api/payments/order/:orderId - create (or reuse) a Razorpay order for our order.
  router.post(
    "/order/:orderId",
    asyncHandler(async (req, res) => {
      if (!gateway.isConfigured()) {
        throw ApiError.unavailable(
          "Online payments are not configured. An administrator must set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (test mode) in backend/.env.",
          { code: "payments_not_configured" }
        );
      }

      // The chosen method is a preference only; the provider and the webhook decide what
      // was actually used. Unknown values are rejected rather than silently ignored.
      const requestedMethod = req.body?.method ? String(req.body.method).trim() : null;
      const requestedUpiApp = req.body?.upiApp ? String(req.body.upiApp).trim() : null;
      if (requestedMethod && !PAYMENT_METHODS.includes(requestedMethod)) {
        throw ApiError.badRequest(`Payment method must be one of: ${PAYMENT_METHODS.join(", ")}.`);
      }
      if (requestedUpiApp && !UPI_APPS.includes(requestedUpiApp)) {
        throw ApiError.badRequest(`UPI app must be one of: ${UPI_APPS.join(", ")}.`);
      }
      if (requestedUpiApp && requestedMethod && requestedMethod !== "upi") {
        throw ApiError.badRequest("A UPI app can only be chosen with the UPI payment method.");
      }

      const order = orders.getOrderDetail(db, req.params.orderId, { userId: req.user.id });
      if (order.paymentStatus === "paid") throw ApiError.conflict("This order is already paid.");
      if (order.status === "cancelled") throw ApiError.conflict("This order was cancelled.");
      if (order.paymentStatus === "refunded") throw ApiError.conflict("This order has been refunded.");

      const existing = db
        .prepare(
          `SELECT * FROM payments WHERE order_id = ? AND status = 'created' AND provider_order_id IS NOT NULL
           ORDER BY rowid DESC LIMIT 1`
        )
        .get(order.id);

      let providerOrderId = existing?.provider_order_id;
      if (!providerOrderId) {
        const created = await gateway.createOrder({
          amountPaise: order.totalPaise,
          receipt: order.orderNumber,
          notes: {
            orderId: order.id,
            userId: req.user.id,
            // Visible to the merchant in the Razorpay dashboard alongside the payment.
            ...(requestedMethod ? { requestedMethod } : {}),
            ...(requestedUpiApp ? { requestedUpiApp } : {}),
          },
        });
        providerOrderId = created.id;
        orders.recordPaymentOrder(db, {
          orderId: order.id,
          providerOrderId,
          amountPaise: order.totalPaise,
          requestedMethod,
          requestedUpiApp,
        });
      }

      res.json({
        keyId: gateway.publicKeyId(),
        providerOrderId,
        amountPaise: order.totalPaise,
        currency: order.currency,
        orderNumber: order.orderNumber,
        orderId: order.id,
        requestedMethod: existing?.requested_method || requestedMethod || null,
        requestedUpiApp: existing?.requested_upi_app || requestedUpiApp || null,
        upiAppTargetable: Boolean(requestedUpiApp && TARGETABLE_UPI_APPS.includes(requestedUpiApp)),
        prefill: { name: req.user.name, email: req.user.email, contact: req.user.phone || "" },
        description: `Smart Agri Track order ${order.orderNumber}`,
      });
    })
  );

  // POST /api/payments/verify - verify the checkout signature, then mark the order paid.
  router.post(
    "/verify",
    asyncHandler(async (req, res) => {
      const razorpayOrderId = req.body?.razorpay_order_id;
      const razorpayPaymentId = req.body?.razorpay_payment_id;
      const signature = req.body?.razorpay_signature;

      if (!razorpayOrderId || !razorpayPaymentId || !signature) {
        throw ApiError.badRequest("razorpay_order_id, razorpay_payment_id and razorpay_signature are required.");
      }

      const order = orders.findOrderByProviderOrderId(db, razorpayOrderId);
      if (!order) throw ApiError.notFound("No order found for that payment reference.");
      if (order.user_id !== req.user.id) throw ApiError.notFound("No order found for that payment reference.");

      const verified = gateway.verifyPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        signature,
      });
      if (!verified) {
        throw ApiError.badRequest("Payment signature verification failed. The order has not been marked paid.");
      }

      const { order: updated, duplicate } = orders.markPaid(db, order.id, {
        providerPaymentId: razorpayPaymentId,
        providerOrderId: razorpayOrderId,
        // The authoritative amount is the stored order total, never a client value.
        amountPaise: order.total_paise,
        method: null,
        signatureVerified: true,
      });

      res.json({ order: updated, duplicate });
    })
  );

  // GET /api/payments/status/:orderId - authoritative status for the confirmation page.
  router.get(
    "/status/:orderId",
    asyncHandler(async (req, res) => {
      const order = orders.getOrderDetail(db, req.params.orderId, { userId: req.user.id });
      res.json({
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        totalPaise: order.totalPaise,
        payment: order.payment,
      });
    })
  );

  return router;
}

module.exports = { createPaymentsRouter };
