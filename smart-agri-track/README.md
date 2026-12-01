# Smart Agri Track 2.0

**AI-powered smart farming and agricultural e-commerce platform.**

Farmers can register, analyse soil with a genuinely trained machine-learning model, read live
location-aware weather, look up crop guidance and live market prices, shop for agricultural
inputs, pay through Razorpay, and track orders. Administrators manage the catalogue, inventory
and fulfilment from a protected console.

> **Honesty note (read this first).** Everything described as *real* below is actually
> implemented and exercised. Product listings and delivery-partner details are clearly-labelled
> sample data; market prices come live from the official data.gov.in Agmarknet feed. Weather comes
> live from Open-Meteo with no key at all (OpenWeatherMap when a key is set). Payments stay
> switched off - with an explicit error, never a fake success - until you add Razorpay keys.
> Model accuracy is reported on the public dataset only; it is not a yield or profitability
> guarantee.

---

## 1. What this project is

| | |
|---|---|
| **Original repository** | [Sarithatammineni/Smart-Agri-Track](https://github.com/Sarithatammineni/Smart-Agri-Track) - a React + Express + `lowdb` demo with a rule-based crop engine, mock market prices, Stripe test checkout and simulated delivery tracking |
| **This version** | A ground-up rewrite of the application layer: real ML service, SQLite schema with migrations and transactions, JWT auth with password reset, server-side cart/order/inventory, Razorpay orders + signature verification + idempotent webhooks, admin console, accessible responsive UI, automated tests and deployment docs |

What was **removed / replaced** (with the reason):

- `lowdb` JSON storage → **SQLite** (`node:sqlite`) with a versioned schema, foreign keys, indexes and transactional inventory. Reason: the JSON file cannot enforce constraints or survive concurrent checkouts.
- Rule-based crop "prediction" (`src/data/cropRules.js`) → **trained scikit-learn model** served by FastAPI. Reason: the brief requires a genuine model with measured evaluation.
- Stripe Checkout redirect → **Razorpay** order + signature verification + webhook reconciliation. Reason: requested gateway and Indian market fit.
- Legacy pages (`Shop`, `PredictCrop`, old `Sidebar`) → `Marketplace`, `SoilAnalysis`, `Layout`. Old URLs `/shop`, `/predict` still redirect, so existing links keep working.

---

## 2. Features

**Authentication & profile**
- Email + password signup/login (bcrypt, cost 10), JWT with `token_version` so password changes revoke old sessions.
- Password reset by single-use, hashed, expiring token. Without SMTP configured the reset link is written to the server log (never returned by the API).
- Profile editing, farm profiles (name, village, district, state, area, soil type, preferred crops, optional coordinates, alert opt-in) and delivery addresses.
- State fields are dropdowns of the 28 states and 8 union territories. The farm form can detect the
  state, district and village from the browser's location: silently when permission is already
  granted, otherwise from the "Detect my location automatically" button. Detection uses
  OpenWeatherMap when a key is configured and the keyless BigDataCloud reverse lookup otherwise.
- Role checks live on the server; roles can only be granted by `scripts/create-admin.js`. No API accepts a client-supplied role.

**Soil analysis + crop recommendation**
- Seven validated inputs (N, P, K, pH, temperature, humidity, rainfall) with units, accepted ranges and per-field hints.
- Server-side validation mirrors the browser: missing, non-numeric and out-of-range values are rejected with a field-specific message.
- Ranked crop candidates with **model confidence**, the inputs used, the strongest contributing features (computed by setting each feature to the dataset median and measuring the change in the predicted probability), general crop info and explicit limitations.
- Every analysis is stored per user; history supports delete and side-by-side comparison of 2–4 analyses.

**Weather & location**
- Geolocation is requested only on a button press; manual place search and reverse geocoding are available.
- Current conditions + 5-day forecast from Open-Meteo by default (no API key), switching to OpenWeatherMap when `OPENWEATHER_API_KEY` is set. Cached server-side (10 min current / 30 min forecast), with timeouts, 429 handling and an explicit error - never invented readings - when the provider cannot be reached.
- Cautious irrigation/heat/rain guidance derived from real readings - never a pesticide recommendation.
- Optional scheduled severe-weather alerts (email/SMS) for saved farms with coordinates; disabled unless credentials and a long-running process exist.

**Market prices**
- Live daily commodity prices from the official data.gov.in Agmarknet resource (Ministry of Agriculture & Farmers Welfare): commodity, variety, market, district, state, min/modal/max price per quintal and arrival date.
- Server-side cache (15 min TTL, 60 s minimum refresh), state and commodity filters, explicit errors for timeouts, rate limits and a rejected key - no sample fallback anywhere.
- When the official API throttles the shared public sample key, the service automatically falls back to a keyless live aggregate feed (pulses, cotton, basmati) and labels the switch in the UI, so real numbers are always shown; setting `DATAGOV_API_KEY` restores the full state-level feed.
- The page refreshes itself every five minutes and shows the feed's update time and fetch time.

**Marketplace, cart, checkout**
- 22 sample products across 8 categories with search, category filter, sort, low-stock/out-of-stock states, product detail pages and related products.
- Server-side cart (`carts`/`cart_items`); quantities clamp to stock and every line re-validates price and availability on read.
- Checkout re-prices the cart from the database, checks stock inside a transaction, reserves inventory, writes `inventory_movements`, and creates the order with an idempotency key so a double submit cannot duplicate an order.
- Order history/detail with fulfilment tracker, payment references, cancellation (stock restored, paid orders refunded through Razorpay).

**Razorpay payments**
- Setup: `cd backend && npm run payments:setup` asks for the test key id and secret, verifies them
  against Razorpay before writing `.env`, and `npm run payments:check` re-verifies at any time.
- Placing an order opens a payment-method step: **UPI / Card / Net banking**. Choosing UPI shows
  Google Pay, PhonePe, Paytm, BHIM and "Any UPI app"; the pick is recorded on the payment and passed
  to Checkout, which opens that method first (and limits the UPI block to the chosen app where
  Razorpay documents an app slug). Razorpay decides which installed apps it offers - a browser
  cannot list them.
- **Checkout page** has the method picker on both the cart and, for a retry, the order page, with a
  live capability check so the UI states plainly whether payments are in test mode or not configured.
- Server creates the Razorpay order; the secret key never reaches the browser.
- Signature verified with HMAC-SHA256 over `razorpay_order_id|razorpay_payment_id` using the official SDK.
- Webhook route parses the raw body and verifies `X-Razorpay-Signature`; events are recorded in `payment_webhook_events` and processed idempotently, so duplicates cannot double-fulfil or double-refund.
- Orders are only marked paid by verification or a verified webhook. Amount and order reference are re-checked server-side.

**Admin console** (`/admin`, server-enforced role)
- Dashboard stats (users, paid revenue, pending fulfilment/payment, low stock).
- Product create/edit/deactivate, category listing, manual stock adjustment with a recorded reason.
- Order list with status filter, detail panel, forward-only fulfilment transitions, cancel/refund.
- Payments table with provider references and signature state - no secrets displayed.

**Interface language**
- English, हिन्दी and తెలుగు, chosen from a switcher in the sidebar (signed in) or the top bar (signed out).
- The preference is stored in `localStorage` and restored on the next visit; `<html lang>` is kept in sync for
  screen readers. Strings without a translation fall back to English, so the UI never shows a raw key.
- UI labels, navigation, forms, checkout and payment steps are translated. Server-supplied content
  (crop names, product text, weather descriptions, market data) remains in the language the API returns.

**Smart farming assistant**
- Rule-based, retrieval-style assistant grounded in a curated knowledge base and the app's own navigation; it answers questions about soil analysis, the model, weather, irrigation, products and orders.
- Refuses to invent disease diagnoses, chemical dosages or regulatory instructions and points to a local expert; it never reads another user's data and cannot perform admin actions.

---

## 3. Architecture

```
Browser (React 18 + Vite)
   |  JSON over /api  (JWT in Authorization: Bearer)
   v
Express API  ──  SQLite (node:sqlite, WAL, migrations, transactions)
   │                 users · farms · addresses · soil_analyses · categories
   │                 products · product_images · carts · cart_items · orders
   │                 order_items · payments · payment_webhook_events
   │                 inventory_movements · weather_cache
   ├── FastAPI + scikit-learn  (crop model, port 8001)    ├── Open-Meteo / OpenWeatherMap (current + forecast, cached)
   ├── data.gov.in Agmarknet   (live market prices, cached; keyless fallback)
   └── Razorpay                (orders, signature verification, webhooks)
```

Design choices: one Express service (no unnecessary microservices) plus a separate Python
process for the ML model, because that is the only part that needs Python. SQLite keeps the
project runnable with zero external accounts while still giving real constraints, indexes and
transactions. Money is stored as **integer paise** everywhere.

---

## 4. Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 18, React Router 6, Vite 5, Axios, Context API, hand-written CSS design system |
| Backend | Node.js ≥ 22.13, Express 4, `node:sqlite`, JWT, bcryptjs, helmet, express-rate-limit, node-cron |
| ML service | Python 3.13, FastAPI, scikit-learn, pandas, joblib, pytest |
| Payments | Razorpay (Orders API, Checkout, signature verification, webhooks) |
| Weather | Open-Meteo (keyless) or OpenWeatherMap with a key |
| Email / SMS (optional) | Nodemailer (SMTP), Twilio |

SQLite is used instead of hosted PostgreSQL so the project runs anywhere without credentials.
Moving to Postgres later means porting `backend/migrations/001_init.sql`; the SQL is plain and
the data-access layer is concentrated in `src/services/*` and `src/routes/*`.

---

## 5. Quick start

Prerequisites: Node.js ≥ 22.13, Python 3.11+, Git.

### 5.1 ML service (start first)

```bash
cd ml
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python train/train.py                 # writes ml/artifacts/crop_model.joblib + metadata
uvicorn app.main:app --port 8001      # or: npm run ml --prefix ../backend
```

`GET http://127.0.0.1:8001/health` → `{"status":"ok","modelReady":true}`.

### 5.2 Backend

```bash
cd backend
npm install
cp .env.example .env      # then edit (see §6)
npm start                 # http://localhost:5000  (schema + sample catalogue seed on first run)
```

Optional: create an administrator (roles can only be granted here):

```bash
npm run create-admin -- admin@example.com "a-long-password" "Admin Name"
```

### 5.3 Frontend

```bash
cd frontend
npm install
npm run dev               # http://localhost:5173, proxies /api to 127.0.0.1:5000
```

### 5.4 First run checklist

1. Sign up at `/signup`.
2. `/soil` → enter values → ranked crops appear and the analysis is saved.
3. `/profile` → add a farm (with coordinates) and a delivery address.
4. `/marketplace` → add products → `/cart` → place the order.
5. `/orders` → open the order, retry payment, cancel if needed.
6. Promote yourself to admin, log in again, open `/admin`.

---

## 6. Environment variables

Copy `backend/.env.example` to `backend/.env`. Never commit `.env`.

| Variable | Required | Purpose |
|---|---|---|
| `NODE_ENV`, `PORT` | no | Runtime (`production` enables HSTS and blocks a weak JWT secret) |
| `APP_BASE_URL` | yes (prod) | Used to build password-reset links |
| `CORS_ORIGINS` | yes (prod) | Comma-separated allowed origins |
| `JWT_SECRET` | **yes** (prod, ≥32 chars) | Token signing; a random dev fallback is used otherwise and a warning is logged |
| `DATABASE_PATH` | no | SQLite file (default `backend/data/agritrack.db`) |
| `ML_SERVICE_URL`, `ML_TIMEOUT_MS` | no | Crop model service (default `http://127.0.0.1:8001`) |
| `OPENWEATHER_API_KEY` | no | Optional; without it weather uses Open-Meteo (keyless). Free OpenWeather key: <https://openweathermap.org/api> |
| `DATAGOV_API_KEY`, `DATAGOV_BASE_URL` | for market prices | Free key from <https://data.gov.in/user/register>; without it the public sample key is used (10 rows max) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | for payments | Dashboard → API Keys (test mode) |
| `RAZORPAY_WEBHOOK_SECRET` | for webhooks | Secret you set when creating the webhook |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | no | Seed/promote an admin at startup |
| `SMTP_*` / `EMAIL_FROM` | for email | Password reset + alerts (Gmail needs an App Password) |
| `TWILIO_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE` | for SMS | Severe-weather SMS |
| `ENABLE_WEATHER_SCHEDULER`, `WEATHER_SCHEDULER_CRON` | no | Scheduled severe-weather checks (needs a long-running server) |
| `FREE_SHIPPING_ABOVE_PAISE`, `SHIPPING_FLAT_PAISE` | no | Checkout charges in paise (default: free above ₹999, else ₹49) |

The API reports configuration state at `GET /api/health`:
`weatherProvider`, `paymentsConfigured`, and (with `?deep=1`) ML availability.

---

## 7. Machine learning

- **Dataset:** Crop Recommendation Dataset (Kaggle `atharvaingle/crop-recommendation-dataset`, 2,200 rows, 7 numeric features, 22 crop labels), fetched from a public mirror and checksummed into `ml/data/crop_recommendation.csv`.
- **Pipeline** (`ml/train/train.py`): validate columns/ranges → stratified 80/20 split **before** preprocessing → 5-fold stratified CV on the training split over six candidates → select by mean macro F1 → fit the winner on the full training split → evaluate once on the held-out 440 rows (accuracy, macro precision/recall/F1, per-class report, confusion matrix) → persist model + metadata (`feature_ranges`, medians, importances, metrics, limitations).
- **Selected model:** Random Forest (200 trees, `class_weight="balanced"`), chosen over Extra Trees, Gradient Boosting, Decision Tree, KNN and Logistic Regression on CV macro F1.
- **Measured results (held-out, 440 rows):** accuracy **0.9932**, macro precision **0.9935**, macro recall **0.9932**, macro F1 **0.9932**. CV means: RF 0.9937 ± 0.0056; Extra Trees 0.9926; Gradient Boosting 0.9869; Decision Tree 0.9852; Logistic Regression 0.9678; KNN 0.9650.
- **Top feature importances:** rainfall 0.2215, humidity 0.2119, K 0.1792, P 0.1537, N 0.1039, temperature 0.0758, pH 0.0539.
- Artifacts: `ml/artifacts/crop_model.joblib`, `ml/artifacts/model_metadata.json` (the API exposes the metrics via `GET /api/soil/model-info`).

**Caveat for the evaluation:** this dataset is clean and partly synthetic, so ~99% is expected and
should not be presented as real-world accuracy. The limitations are shown in the UI.

Retrain with `python ml/train/train.py`; test the service with `python -m pytest ml/tests -q`
(from the repository root).

---

## 8. Database

Schema: [`backend/migrations/001_init.sql`](backend/migrations/001_init.sql), applied automatically
on startup by `backend/src/db/index.js` (idempotent `CREATE … IF NOT EXISTS`, WAL mode,
`PRAGMA foreign_keys = ON`).

Tables: `users`, `password_reset_tokens`, `farms`, `addresses`, `soil_analyses`, `categories`,
`products`, `product_images`, `carts`, `cart_items`, `orders`, `order_items`, `payments`,
`payment_webhook_events`, `inventory_movements`, `weather_cache`.

- Money: integer paise (`price_paise`, `*_paise`). No floating-point arithmetic in the backend.
- Every ownership table carries `user_id` with a foreign key; all queries filter by the
  authenticated user id taken from the JWT - never from the request body.
- Checkout, cancellation and refunds run inside `BEGIN IMMEDIATE` transactions so stock cannot
  oversell and webhook retries are idempotent.
- Seed data (`npm run seed`) inserts the sample catalogue only; no user rows.

Because SQLite has no Row-Level Security, authorisation is enforced in the service layer and
covered by tests (`tests/security.test.js`, `tests/commerce.test.js`). If you migrate to
Supabase/Postgres, add RLS policies mirroring those checks (`user_id = auth.uid()` for user
tables, admin-only for catalogue writes).

---

## 9. API

Full endpoint list with request/response examples: [`docs/API.md`](docs/API.md).
Health: `GET /api/health`.

---

## 10. Testing

```bash
cd backend && npm test          # Node test runner, 68 tests
python -m pytest ml/tests -q    # 10 tests (run from the repo root)
cd frontend && npm run build    # production build check
```

Coverage highlights (all executed):

- `auth.test.js` - signup/login/me, duplicate email, weak password, invalid token, password change revokes old tokens, reset flow.
- `soil.test.js` - valid prediction, missing field, non-numeric, out-of-range, ML service down, history isolation and delete, comparison limits.
- `commerce.test.js` - catalogue filters, cart add/update/remove, stock clamping, price tampering ignored, checkout, idempotent duplicate submit, unauthorised order access.
- `payments.test.js` - order creation, invalid signature, verified signature marks paid exactly once, duplicate webhook event, unconfigured gateway (503), refund on cancel.
- `weather.test.js` - current + forecast, caching, provider errors, invalid coordinates, the keyless Open-Meteo provider, and an explicit failure when the provider is down.
- `assistant.test.js` - navigation answers, refusal to diagnose/dose, prompt-length validation, context handling.
- `security.test.js` - admin-only routes, role escalation attempts, CORS rejection, rate-limit headers, sanitised errors, SQL-injection-shaped input.

Manual procedures for services that need real credentials: [`docs/DEMO.md`](docs/DEMO.md).

---

## 11. Deployment

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). Summary:

| Component | Where |
|---|---|
| Frontend | Any static host (Vercel/Netlify/Cloudflare Pages) - `npm run build`, rewrite all routes to `index.html`, proxy `/api` to the API |
| Backend | Render/Railway/Fly/VPS (needs a writable disk for SQLite and a long-running process for the alert scheduler) |
| ML service | Render/Railway/Fly Docker service running uvicorn |
| Database | SQLite file on a persistent volume. For serverless or multi-instance hosting, migrate to managed Postgres first |
| Payments | Razorpay live keys + webhook pointing at `/api/payments/webhook` |

HSTS, CORS, rate limits and the weak-secret guard are active when `NODE_ENV=production`.
Credentials must be set in the host's secret manager, never in the repo.

---

## 12. Repository layout

```
backend/
  migrations/001_init.sql       schema
  scripts/create-admin.js       the only way to grant admin
  src/app.js                    Express wiring, security middleware, error handling
  src/config.js                 env parsing + validation
  src/db/                       connection, migration runner, seed
  src/middleware/auth.js        JWT attach/requireAuth/requireAdmin
  src/routes/                   auth · profile · soil · weather · crops · market ·
                                products · cart · orders · payments · admin · assistant
  src/services/                 catalog, cart, orders, weather, mlClient, razorpayGateway,
                                assistant, alerts, email, weatherScheduler
  src/utils/                    money, validate, errors
  tests/                        60 integration tests (node:test)
frontend/
  src/api.js                    typed-ish API client
  src/context/                  Auth, Cart, App (notifications)
  src/components/               Layout (sidebar/topbar), ProtectedRoute, StatusBadge, ChatBot
  src/pages/                    Landing, auth, Dashboard, SoilAnalysis, Weather, CropGuide,
                                Market, Marketplace, ProductDetail, Cart, Orders, OrderDetail,
                                Profile, Admin
  src/index.css                 design tokens + component layer
ml/
  train/train.py                training + evaluation + artifact export
  app/main.py, model_service.py FastAPI endpoints and model loading
  artifacts/                    model + metadata
  tests/test_api.py             pytest suite
docs/                           API, Razorpay setup, deployment, demo script
```

---

## 13. Known limitations

1. **Razorpay credentials not included.** No Razorpay keys ship with the repo, so payments return HTTP 503 with an explanation. The code path is implemented and unit-tested against a stub gateway; it is not "verified live" here. Weather needs no key (Open-Meteo) and was exercised live.
2. **No live payment has been executed.** Signature verification, idempotent webhooks and refund handling are exercised in automated tests against a stub gateway. Do a real ₹1 Razorpay test-mode run with your own keys before claiming end-to-end payment success.
3. **SQLite is single-instance.** Fine for a demo, not for horizontal scaling or serverless.
4. **The catalogue is sample data.** No certifications or real merchants. Market prices are live from the data.gov.in Agmarknet resource; without `DATAGOV_API_KEY` the feed is queried with the provider's public sample key, which returns at most 10 rows per request.
5. **Delivery tracking is a status pipeline**, not a logistics integration; delivery contact details are simulated.
6. **Assistant is rule-based**, not an LLM; it is intentionally conservative about diagnoses and dosages.
7. **Email/SMS are optional and unverified here** (no SMTP/Twilio credentials); password-reset falls back to logging the link.
8. **Model accuracy reflects a clean public dataset**, not field performance.
9. **Product photos are illustrative.** Each of the 22 seeded products has a real, licensed photograph in `backend/assets/products` (Wikimedia Commons, see `backend/src/data/productPhotos.js` for the licence and author of each file). They show that kind of input or equipment - a fertiliser sack, DAP granules, a knapsack sprayer - not the exact retail pack, because the catalogue has no real merchant inventory. Products created later through the admin API fall back to generated artwork until a photo is supplied.
10. English only; no offline/PWA support.

---

## 14. Demo script

See [`docs/DEMO.md`](docs/DEMO.md) for a timed 8-minute walkthrough (farmer flow, admin flow,
what to say about the model, and the failure states that prove the system is honest).

Screenshot: [`docs/screenshots/01-landing.png`](docs/screenshots/01-landing.png). Capture the rest
with the script in `docs/DEMO.md` (screenshots require a visible browser window).

---

## 15. License

MIT.
