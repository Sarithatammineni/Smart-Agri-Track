import { createPaymentOrder, verifyPayment } from "../api";

let scriptPromise = null;

export function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Could not load Razorpay Checkout. Check your internet connection."));
    };
    document.body.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Razorpay only exposes documented app slugs for the UPI intent flow; anything else is
 * offered through the provider's default UPI list (which is what a customer sees anyway).
 */
const TARGETABLE_UPI_APPS = { google_pay: "Google Pay", phonepe: "PhonePe" };

const METHOD_SEQUENCE = {
  // Landing on the chosen method first, with the other methods still reachable.
  card: ["card", "upi", "netbanking"],
  netbanking: ["netbanking", "upi", "card"],
  upi: ["upi", "card", "netbanking"],
};

/** True on phones/tablets, where Razorpay launches UPI apps instead of showing a QR code. */
export function isMobileDevice() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

function buildDisplayConfig({ method, upiApp }) {
  const sequence = METHOD_SEQUENCE[method] || ["upi", "card", "netbanking"];
  const appName = TARGETABLE_UPI_APPS[upiApp];

  if (method === "upi" && appName) {
    return {
      blocks: {
        upi_app: {
          name: `${appName} (UPI)`,
          instruments: [{ method: "upi", flows: ["intent"], apps: [upiApp] }],
        },
      },
      sequence: ["block.upi_app", ...sequence],
      preferences: { show_default_blocks: true },
    };
  }

  return { sequence, preferences: { show_default_blocks: true } };
}

/**
 * Opens Razorpay Checkout for an existing order and verifies the result on the server.
 * `method` (upi | card | netbanking) and `upiApp` only steer what Checkout shows first -
 * the provider and the server-side verification decide what was actually paid.
 * Resolves 'paid' only after the backend confirms the signature; 'dismissed' otherwise.
 */
export async function payForOrder({ orderId, user, method = null, upiApp = null }) {
  const payment = await createPaymentOrder(orderId, {
    ...(method ? { method } : {}),
    ...(upiApp ? { upiApp } : {}),
  });
  await loadRazorpay();

  return new Promise((resolve, reject) => {
    const prefill = { ...payment.prefill };
    // Razorpay honours prefill.method only when both email and contact are supplied.
    if (method && prefill.email && prefill.contact) prefill.method = method;

    const options = {
      key: payment.keyId,
      amount: payment.amountPaise,
      currency: payment.currency,
      name: "Smart Agri Track",
      description: payment.description,
      order_id: payment.providerOrderId,
      prefill,
      config: { display: buildDisplayConfig({ method, upiApp }) },
      theme: { color: "#4B6B3A" },
      notes: {
        orderNumber: payment.orderNumber,
        ...(payment.requestedMethod ? { requestedMethod: payment.requestedMethod } : {}),
        ...(payment.requestedUpiApp ? { requestedUpiApp: payment.requestedUpiApp } : {}),
      },
      handler: async (response) => {
        try {
          await verifyPayment({
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
          resolve("paid");
        } catch (err) {
          reject(
            new Error(
              err?.response?.data?.error ||
                "The payment could not be verified. If money was deducted, the webhook will reconcile it; contact support with your order number."
            )
          );
        }
      },
      modal: {
        ondismiss: () => resolve("dismissed"),
      },
    };

    const checkout = new window.Razorpay(options);
    checkout.on("payment.failed", (response) => {
      reject(new Error(response?.error?.description || "Payment failed at Razorpay."));
    });
    checkout.open();
  });
}
