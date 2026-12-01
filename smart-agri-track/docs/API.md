# API reference

Base URL: `http://localhost:5000/api` (dev). All responses are JSON.

- **Auth:** send `Authorization: Bearer <jwt>` for endpoints marked **auth**. The token is issued by
  `POST /auth/login` or `POST /auth/signup` and expires after `JWT_EXPIRES_IN` (default 7 days).
- **Admin:** endpoints marked **admin** require `role = "admin"` **in the database**, not in the token
  payload alone. Grant it with `npm run create-admin -- <email> <password> "<Name>"`.
- **Errors:** `{ "error": "Human readable message", "details": {...} | null }` with a matching
  status code (400 validation, 401 unauthenticated, 403 forbidden, 404 not found, 409 conflict,
  413 body too large, 429 rate limited, 500 sanitised server error, 503 integration not
  configured). Stack traces and secrets are never returned.
- **Money:** every amount is an integer number of **paise** (₹1 = 100). Requests that accept a
  price use paise too (`pricePaise`).

Rate limits (per IP): auth 40 / 15 min · weather 60 / min · assistant 30 / min · payments 30 / min ·
other writes 120 / min.

---

## Health

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/` | - | Service name and version |
| GET | `/api/health` | - | `database`, `ml`, `weatherProvider` (`open-meteo` or `openweathermap`), `paymentsConfigured`; add `?deep=1` to ping the ML service |

---

## Authentication - `/api/auth`

| Method | Path | Auth | Body / notes |
|---|---|---|---|
| POST | `/signup` | - | `{ name, email, password, phone? }` → `201 { token, user }` |
| POST | `/login` | - | `{ email, password }` → `{ token, user }` |
| GET | `/me` | auth | Current user |
| PATCH | `/me` | auth | `{ name?, phone? }` |
| POST | `/change-password` | auth | `{ currentPassword, newPassword }` - bumps `token_version`, invalidating other sessions |
| POST | `/forgot-password` | - | `{ email }` → always `{ message }` (no account enumeration). Link is emailed when SMTP is configured, otherwise logged server-side |
| POST | `/reset-password` | - | `{ token, password }` |

`user` shape: `{ id, name, email, phone, role, createdAt }`. Passwords: ≥ 8 characters, bcrypt cost 10.

```bash
curl -s -X POST localhost:5000/api/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ravi","email":"ravi@example.com","password":"FarmDemo!2026"}'
```

---

## Profile, farms, addresses

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/profile` | auth | `{ user, farms, addresses }` |
| GET/POST | `/farms` | auth | List / create a farm profile (max 10) |
| PATCH/DELETE | `/farms/:id` | auth | Update / delete own farm |
| GET/POST | `/addresses` | auth | List / create delivery address (max 10) |
| PATCH/DELETE | `/addresses/:id` | auth | Update / delete own address |

Farm body: `{ name, village?, district?, state?, latitude?, longitude?, areaAcres?, soilType?, preferredCrops?, alertsEnabled? }`,
where `preferredCrops` is an **array of strings** (max 10, 40 chars each) and coordinates are optional
decimal degrees. `preferredCrops` is returned as an array.
Address body: `{ recipientName, phone, line1, line2?, city, state, pincode, label?, isDefault? }`.
Ownership is enforced with `WHERE id = ? AND user_id = ?`; another user's id returns 404.

---

## Soil analysis - `/api/soil`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/model-info` | - | Model name/version, dataset, metrics, crops, limitations |
| POST | `/analyze` | auth | Analyzes **and saves** the result |
| GET | `/history` | auth | Own analyses, newest first |
| POST | `/compare` | auth | `{ ids: [..] }` - 2–4 of your own analyses |
| GET | `/:id` | auth | One analysis (own only) |
| DELETE | `/:id` | auth | Delete own analysis |

Analyze body:

```json
{ "N": 90, "P": 42, "K": 43, "temperature": 26, "humidity": 82, "ph": 6.5, "rainfall": 200,
  "locationLabel": "Guntur, Andhra Pradesh", "latitude": 16.3, "longitude": 80.45 }
```

Accepted ranges: N/P/K 0–300 kg/ha · temperature −10–55 °C · humidity 0–100 % · pH 0–14 ·
rainfall 0–1000 mm. Anything missing, non-numeric or out of range → `400` naming the field.

Response (abridged):

```json
{
  "id": "…", "createdAt": "2026-10-29T…",
  "inputs": { "N": 90, "P": 42, "K": 43, "temperature": 26, "humidity": 82, "ph": 6.5, "rainfall": 200 },
  "candidates": [
    { "rank": 1, "crop": "rice", "confidence": 0.6003,
      "info": { "displayName": "Rice (Paddy)", "season": "Kharif…", "durationDays": "100-150", "waterNeed": "High…", "notes": "…" } },
    { "rank": 2, "crop": "jute", "confidence": 0.39 }
  ],
  "topFactors": [ { "feature": "rainfall", "value": 200, "datasetMedian": 94.87, "impact": 0.59 } ],
  "model": { "name": "random_forest", "version": "random_forest-20261029" },
  "limitations": ["…"], "disclaimer": "…"
}
```

`confidence` is the model's probability for the label on its dataset - explicitly not a yield or
success guarantee. If the ML service is down the endpoint returns `503` with a clear message.

---

## Weather - `/api/weather`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/?lat=&lon=&label=` | - | Current + 5-day forecast. `label` is optional and used as the place name when the provider does not return one |
| GET | `/search?q=` | - | Geocoding search (place suggestions) |
| GET | `/reverse?lat=&lon=` | - | Reverse geocode a coordinate into a label. Returns `{ location: null }` on the keyless provider, which has no reverse lookup |

Two real providers back this route: OpenWeatherMap when `OPENWEATHER_API_KEY` is set, otherwise
Open-Meteo (no key required). `current.source` and `provider` name the one that answered; there is
no synthetic fallback, so an unreachable provider is an error rather than invented numbers.

Responses include `current` (temperature, feels-like, humidity, wind, rainfall, condition, observed
time), `forecast` (per-day min/max, condition, precipitation), `location.label` and
`fetchedAt`/cache metadata. Results are cached (10 min current, 30 min forecast) and upstream
429/5xx errors are surfaced as `502`/`503`, never as invented data.

---

## Crops & market

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/crops` | - | 22 supported crops with guidance |
| GET | `/api/crops/:name` | - | One crop |
| GET | `/api/market` | - | Live daily prices from the data.gov.in Agmarknet feed |
| GET | `/api/market?state=Maharashtra&commodity=Onion&limit=50` | - | Filtered live prices |
| GET | `/api/market?refresh=1` | - | Refetch from the provider if the cached copy is older than 60 s |

`/api/market` returns `{ source, resourceId, unit, fetchedAt, updatedAt, total, count, limit, keySource, filters, records[], notice }`.
Each record carries `commodity`, `variety`, `grade`, `market`, `district`, `state`, `arrivalDate`,
`minPrice`, `modalPrice`, `maxPrice` and `unit` (INR per quintal). Responses are cached for 5 minutes;
provider failures return 503 with `market_timeout`, `market_unreachable`, `market_rate_limited`,
`market_invalid_key` or `market_provider_error`. There is no sample fallback.

Crop info is general agronomic guidance, not a recommendation to grow it.

---

## Products - `/api/products`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/` | - | Query: `q`, `category` (id), `sort` (`relevance\|price_asc\|price_desc\|name\|stock`), `inStock=1`, `limit`, `offset`. Returns `{ items, total, limit, offset }` |
| GET | `/categories` | - | Categories with active product counts |
| GET | `/:id` | - | Product detail (specifications, usage, safety notice) |
| GET | `/:id/related` | - | Same-category products |
| GET | `/:id/image` | - | Bundled product photograph (`image/jpeg`). Products without a photo redirect to the generated artwork |
| GET | `/:id/image.svg` | - | Generated artwork, used when a product has no photograph |

Each product also carries `imageUrl` (absolute API path) and `imageCredit` - `{ subject, license,
artist, source }` for photographed products, `null` otherwise. The credit is shown under the photo
in the UI, as the CC BY / CC BY-SA licences require.

All products are labelled sample data; prices and stock come from the database.

---

## Cart - `/api/cart` auth

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/` | - | Cart with live prices, stock warnings and totals |
| POST | `/items` | `{ productId, quantity }` | Add or increment; quantity clamped to stock |
| PATCH | `/items/:productId` | `{ quantity }` | Set quantity (1…min(99, stock)) |
| DELETE | `/items/:productId` | - | Remove line |
| DELETE | `/` | - | Clear cart |

The cart is stored server-side; the browser never sends prices. A response line looks like
`{ productId, name, unit, quantity, unitPricePaise, lineTotalPaise, stock, stockWarning, imageUrl }`,
plus `{ subtotalPaise, shippingPaise, totalPaise, hasBlockingIssue }`.

---

## Orders - `/api/orders` auth

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/` | `{ addressId, idempotencyKey, notes? }` | Re-prices the cart, checks stock inside a transaction, reserves inventory, creates a `pending_payment` order. Same idempotency key returns the existing order instead of duplicating it |
| GET | `/` | - | Own orders |
| GET | `/:id` | - | Own order detail (items, address, payment, `cancellable`, delivery agent for shipped orders) |
| POST | `/:id/cancel` | `{ reason }` | Cancels, restores stock, refunds through Razorpay when the order was paid |

Errors: `400` empty cart / missing address / stock problem, `409` idempotency conflict,
`404` for another user's order.

---

## Payments - `/api/payments`

| Method | Path | Auth | Body | Notes |
|---|---|---|---|---|
| GET | `/capabilities` | - | `{ provider, configured, mode, methods[], upiApps[] }` - the live payment options the checkout can offer. `mode` is `test`/`live`/`unconfigured` |
| POST | `/order/:orderId` | auth | `{ method?, upiApp? }` | Creates (or reuses) a Razorpay order for your pending order and returns `{ keyId, providerOrderId, amountPaise, currency, prefill, orderNumber, requestedMethod, requestedUpiApp, upiAppTargetable }`. `method` is `upi`\|`card`\|`netbanking`, `upiApp` is `google_pay`\|`phonepe`\|`paytm`\|`bhim`\|`any` (only with `method: "upi"`); anything else is `400`. `503` when keys are missing |
| POST | `/verify` | auth | `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }` | HMAC-SHA256 verification against the stored order; marks the order paid **once**; `400` on a bad signature, `404` if the payment is not yours |
| POST | `/webhook` | signature | Razorpay event JSON | Raw-body signature check (`X-Razorpay-Signature`), recorded in `payment_webhook_events`, processed idempotently (`payment.captured`, `payment.failed`, `order.paid`, `refund.processed`) |
| GET | `/status/:orderId` | auth | - | Current order + payment status for polling after a redirect |

The secret key never leaves the server, and the client callback alone never marks an order paid.

The chosen method is a **preference recorded on the payment row** (`requested_method`,
`requested_upi_app`) and copied into the Razorpay order notes; it is never treated as proof of
payment. Only `card`, `netbanking` and `upi` from Razorpay's documented `prefill.method` values are
accepted. Only `google_pay` and `phonepe` can be targeted in Checkout via `config.display`;
Razorpay itself decides which installed UPI apps are offered on the customer's device - a browser
cannot enumerate installed apps.

---

## Assistant - `/api/assistant`

| Method | Path | Auth | Body |
|---|---|---|---|
| POST | `/` | - | `{ message, context? }` where `context` may carry `{ page, crop, location }` |

Returns `{ reply, suggestions[], source }`. The assistant is deliberately limited: it explains the
app and general agriculture, refuses to invent disease diagnoses/chemical doses/regulations, and
never reads another user's records. Message length is capped (600 characters) and the endpoint is
rate limited.

---

## Admin - `/api/admin` admin

Every route below returns `403` for non-admins.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/stats` | - | `{ users, paidOrders, revenuePaise, pendingFulfilment, pendingPayments, lowStock }` |
| GET | `/products` | - | Query `q`; includes inactive products |
| POST | `/products` | `{ categoryId, name, sku, description, pricePaise, unit, stock, sellerName?, usageInfo?, safetyInfo?, isActive? }` | Creates a product |
| PATCH | `/products/:id` | any of the above | Updates |
| DELETE | `/products/:id` | - | Soft-deactivates (keeps order history intact) |
| POST | `/products/:id/stock` | `{ delta, reason }` | Adjusts stock and records an `inventory_movements` row |
| GET | `/categories` | - | All categories |
| POST | `/categories` | `{ name, description? }` | Creates a category |
| PATCH | `/categories/:id` | `{ name?, description? }` | Renames a category |
| GET | `/orders` | - | Query `status`; newest first, with customer summary |
| GET | `/orders/:id` | - | Full order with items, address and payment |
| PATCH | `/orders/:id/status` | `{ status }` | Forward-only fulfilment transitions (`confirmed → processing → shipped → out_for_delivery → delivered`) |
| POST | `/orders/:id/cancel` | `{ reason }` | Cancels, restores stock, refunds if paid |
| GET | `/payments` | - | Payment attempts with provider references and signature state (no secrets) |

---

## Status values

**Order:** `pending_payment`, `confirmed`, `processing`, `shipped`, `out_for_delivery`, `delivered`, `cancelled`
**Payment:** `pending`, `paid`, `failed`, `refunded`
**Order payment summary:** `pending`, `paid`, `failed`, `refunded`

---

## Example: full checkout with curl

```bash
B=http://localhost:5000/api
TOKEN=$(curl -s -X POST $B/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"ravi@example.com","password":"FarmDemo!2026"}' | jq -r .token)
AUTH="Authorization: Bearer $TOKEN"

curl -s $B/products?limit=1 -H "$AUTH"                       # pick an id
curl -s -X POST $B/cart/items -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"productId":"prd-biofert","quantity":2}'
curl -s $B/addresses -H "$AUTH"                              # need an addressId
curl -s -X POST $B/orders -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"addressId":"<id>","idempotencyKey":"demo-1"}'
curl -s -X POST $B/payments/order/<orderId> -H "$AUTH"       # 503 unless Razorpay keys are set
```
