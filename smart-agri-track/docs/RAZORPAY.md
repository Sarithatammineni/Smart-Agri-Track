# Razorpay setup and payment verification

This project integrates Razorpay with the standard server-side flow. **No keys are included** -
until you add them, `POST /api/payments/order/:id` returns `503` and the UI says so explicitly.

> Status in this repository: the flow is implemented and covered by automated tests against a
> stub gateway (signature verification, duplicate webhook, refund-on-cancel, unconfigured
> gateway). A real test-mode payment has **not** been executed here because no merchant keys
> were available. Do the manual run below before presenting "payments work".

---

## 0. Quick setup (one command)

From the `backend` folder:

```bash
npm run payments:setup   # asks for the key id + secret (secret input hidden), verifies with Razorpay, writes .env
npm run payments:check   # any time: are the keys present, test or live, and accepted by Razorpay?
```

`payments:setup` calls `https://api.razorpay.com/v1/orders` with the pair before saving, so a
mistyped key is rejected instead of being written. It never prints the secret and leaves the rest
of `.env` untouched. Restart the API afterwards (`npm run dev`).

---

## 1. Get test keys

1. Create an account at <https://dashboard.razorpay.com/signup>.
2. Stay in **Test Mode** (toggle top-right).
3. **Account & Settings → API Keys → Generate Key**. Copy the **Key ID** and **Key Secret**
   (the secret is shown once).

Put them in `backend/.env`:

```env
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxx
RAZORPAY_WEBHOOK_SECRET=<a long random string you choose>
RAZORPAY_CURRENCY=INR
```

Restart the backend. `GET /api/health` should now report `"paymentsConfigured": true`.

**Never** put the secret in frontend code, a `VITE_` variable, the database, or git. Only the
Key ID is sent to the browser.

---

## 2. How the flow works

```
POST /api/orders            → validates cart + stock in a transaction, reserves inventory,
                              creates order (status pending_payment, payment pending)
POST /api/payments/order/:id → server creates a Razorpay order for the authoritative amount
                              (idempotent: reuses an existing provider order)
Browser                     → opens Razorpay Checkout with key ID + provider order id
POST /api/payments/verify    → HMAC-SHA256(order_id|payment_id, key_secret) compared with the
                              signature; amount + order reference re-checked against the DB;
                              marks paid once, confirms the order
POST /api/payments/webhook   → raw body verified with the webhook secret; recorded in
                              payment_webhook_events, processed idempotently (duplicates return
                              {"status":"duplicate"})
```

Guarantees:

- The browser cannot set the amount, the currency or the paid state.
- A success callback alone never marks an order paid - the signature must verify.
- Duplicate verification or webhook deliveries cannot double-confirm an order or double-decrement
  stock; the payment row is only transitioned while still `pending`.
- Failed/dismissed payments leave the order `pending_payment`; the user can retry from the order page.

Signature details:

| What | Header/field | Algorithm |
|---|---|---|
| Checkout verification | `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature` | `HMAC_SHA256(order_id + "|" + payment_id, KEY_SECRET)` |
| Webhook | `X-Razorpay-Signature` over the **raw** request body | `HMAC_SHA256(rawBody, WEBHOOK_SECRET)` |

The webhook route is mounted before `express.json()` so the raw bytes are preserved.

### Choosing a payment method at checkout

Checkout is two steps: review the cart, then pick **UPI**, **Card** or **Net banking**. The choice
is sent to `POST /api/payments/order/:orderId` as `{ method, upiApp? }` and stored on the payment row
(`requested_method`, `requested_upi_app`) plus the Razorpay order notes. It only steers what Checkout
opens first:

- `prefill.method` = `upi` | `card` | `netbanking` (Razorpay's documented values; honoured when the
  profile has an email and phone, which the backend prefills).
- `config.display.sequence` orders the chosen method first, with the others still reachable.
- Picking **Google Pay** or **PhonePe** adds a `config.display.blocks.upi_app` block restricted to
  that app's UPI intent flow. Those are the only two app slugs Razorpay documents as targetable.
  Paytm/BHIM/“Any UPI app” use the provider's normal UPI block.

UPI apps actually offered are decided by Razorpay on the customer's device, not by this app: a
browser cannot enumerate installed apps, and Razorpay shows its top PSP list regardless of install
state. On Android/iOS mobile web the intent flow opens the chosen app; on desktop Checkout shows a
QR code. The `GET /api/payments/capabilities` endpoint reports the current configuration so the UI
can say plainly whether payments are live, in test mode, or not configured yet.

---

## 3. Webhook setup (needed for delayed/duplicate payment events)

1. Expose your local API, e.g. `ngrok http 5000` → `https://<subdomain>.ngrok-free.app`.
2. Dashboard → **Account & Settings → Webhooks → Add New Webhook**.
3. URL: `https://<subdomain>.ngrok-free.app/api/payments/webhook`
4. Secret: the same value as `RAZORPAY_WEBHOOK_SECRET`.
5. Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`.
6. Save, then pay a test order and confirm:
   - `GET /api/orders/:id` shows `paymentStatus: "paid"` and `status: "confirmed"`.
   - The same webhook delivered twice returns `{"status":"duplicate"}` and changes nothing.
   - `GET /api/admin/payments` shows the provider order/payment ids and `signatureVerified`.

Webhook signature failures return `400` and are not stored as processed events.

---

## 4. Manual test-mode test

1. Configure keys, restart backend and frontend.
2. Sign up, add a delivery address, add a product to the cart (e.g. ₹290).
3. Place the order → Razorpay Checkout opens with amount `29000`.
4. Use the official test card `4111 1111 1111 1111`, any future expiry, any CVV, OTP `1234`
   (Razorpay's documented test values; check their docs if they change).
5. Expect: redirect to `/orders/:id?paid=1`, "Payment verified" notice, order `confirmed`,
   payment `paid`, stock decremented once.
6. Repeat with a **cancelled** payment: order stays `pending_payment`, no stock change beyond the
   reservation, and "Pay now" works.
7. Tamper test: with the network tab, change the signature in the verify request → server returns
   `400` and the order is not marked paid.

Record what you observed (screenshot + order id) for your report - the automated tests are not a
substitute for one real test-mode payment.

---

## 5. Refunds

- Cancelling a **paid** order triggers `payments.refund` through the SDK for the full amount.
- The order becomes `cancelled`, the payment `refunded`, and reserved stock is returned.
- If the refund call fails, the order is still cancelled and the failure is logged; process the
  refund manually in the Razorpay dashboard. (Razorpay refunds in test mode are instant.)
- Paid orders need an administrator to cancel/refund - customers cannot.

---

## 6. Go-live checklist

- [ ] Complete KYC / merchant activation in Razorpay.
- [ ] Generate **live** keys; store them in the host's secret manager.
- [ ] Create the live webhook with a fresh secret and the production URL.
- [ ] Serve the app over HTTPS on a verified domain (Razorpay requires it).
- [ ] Set `NODE_ENV=production` (enables HSTS and blocks weak JWT secrets).
- [ ] Run one authorised low-value live payment, then refund it.
- [ ] Keep `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` out of logs and the repo.

Until then, keep the deployment in test mode: no real money should move.
