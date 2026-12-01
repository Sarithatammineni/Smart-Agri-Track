/**
 * Razorpay integration (official Node SDK for API calls, official HMAC scheme for verification).
 *
 * Security model:
 *  - Key secret and webhook secret stay on the server; the browser only receives the public key id.
 *  - A payment is never marked paid from the browser callback alone: the checkout signature is
 *    verified here, and Razorpay webhooks are verified against the raw request body.
 *  - Amount is always recomputed server-side from the stored order.
 */
const crypto = require("crypto");
const { ApiError } = require("../utils/errors");

function hmacHex(data, secret) {
  return crypto.createHmac("sha256", secret).update(data).digest("hex");
}

function safeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufferA = Buffer.from(a, "utf8");
  const bufferB = Buffer.from(b, "utf8");
  if (bufferA.length !== bufferB.length) return false;
  return crypto.timingSafeEqual(bufferA, bufferB);
}

function createRazorpayGateway({ keyId, keySecret, webhookSecret }) {
  const configured = Boolean(keyId && keySecret);
  let client = null;

  function getClient() {
    if (!configured) {
      throw ApiError.unavailable(
        "Online payments are not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (test mode) to backend/.env.",
        { code: "payments_not_configured" }
      );
    }
    if (!client) {
      // Loaded lazily so the app runs without the SDK when payments are disabled.
      const Razorpay = require("razorpay");
      client = new Razorpay({ key_id: keyId, key_secret: keySecret });
    }
    return client;
  }

  return {
    name: "razorpay",
    isConfigured: () => configured,
    publicKeyId: () => keyId || null,

    async createOrder({ amountPaise, receipt, notes }) {
      if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
        throw ApiError.badRequest("Payment amount must be a positive integer in paise.");
      }
      try {
        const order = await getClient().orders.create({
          amount: amountPaise,
          currency: "INR",
          receipt,
          notes,
          payment_capture: 1,
        });
        return { id: order.id, amount: order.amount, currency: order.currency, status: order.status };
      } catch (err) {
        const description = err?.error?.description || err?.message || "unknown error";
        throw ApiError.unavailable(`Razorpay order creation failed: ${description}`, {
          code: "razorpay_order_failed",
        });
      }
    },

    /** Verifies `razorpay_signature` for a checkout response. */
    verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId, signature }) {
      if (!keySecret) return false;
      if (!razorpayOrderId || !razorpayPaymentId || !signature) return false;
      const expected = hmacHex(`${razorpayOrderId}|${razorpayPaymentId}`, keySecret);
      return safeEqualHex(expected, signature);
    },

    /** Verifies the X-Razorpay-Signature header against the exact raw body. */
    verifyWebhookSignature({ rawBody, signature }) {
      if (!webhookSecret) return false;
      if (!rawBody || !signature) return false;
      const expected = hmacHex(rawBody, webhookSecret);
      return safeEqualHex(expected, signature);
    },

    async refund({ paymentId, amountPaise, notes }) {
      if (!configured) {
        throw ApiError.unavailable("Razorpay is not configured; refunds must be processed in the dashboard.");
      }
      try {
        return await getClient().payments.refund(paymentId, {
          amount: amountPaise,
          notes: notes || {},
        });
      } catch (err) {
        throw ApiError.unavailable(
          `Razorpay refund failed: ${err?.error?.description || err?.message || "unknown error"}`,
          { code: "razorpay_refund_failed" }
        );
      }
    },

    async fetchPayment(paymentId) {
      return getClient().payments.fetch(paymentId);
    },
  };
}

module.exports = { createRazorpayGateway, hmacHex, safeEqualHex };
