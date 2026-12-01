# Demo script and verification record

Two things in one file: (1) an 8-minute walkthrough you can run in front of an examiner, and
(2) exactly what was verified in this repository and what is still unverified.

---

## 1. Preparation (5 minutes before the demo)

```bash
# terminal 1 - ML service
cd ml && source .venv/bin/activate && uvicorn app.main:app --port 8001

# terminal 2 - API (needs backend/.env with JWT_SECRET; weather/payments optional)
cd backend && npm start

# terminal 3 - UI
cd frontend && npm run dev
```

Then, in the browser: open <http://localhost:5173>, sign up, add a farm profile with coordinates
and a delivery address, and promote an admin account so the admin part is ready:

```bash
cd backend && npm run create-admin -- admin@example.com "AdminDemo!2026" "Platform Admin"
```

Have a second browser window (or a private window) ready for the "two accounts, isolated data"
test. If you configured Razorpay, keep the test card `4111 1111 1111 1111` handy.

---

## 2. The 8-minute walkthrough

1. **Landing (30 s).** Point at the "What is real in this project" card: real = auth, ML model,
   weather, Razorpay verification, SQLite transactions, live data.gov.in market prices;
   sample = catalogue, delivery partner. Say this out loud - it sets the tone for the whole review.
2. **Soil analysis (2 min).** `/soil` → show units, ranges and hints per field. Enter
   `N 90, P 42, K 43, temp 26, humidity 82, pH 6.5, rainfall 200` → rice #1 at ~60 % confidence,
   jute second. Show the "What influenced this result" bars (rainfall +59 pts) and the
   limitations box. Then submit an invalid value (e.g. pH 20) to show the server-side validation
   message. Save two analyses and use **Compare selected**.
3. **Model transparency (30 s).** Scroll to "About the model": algorithm, version, held-out
   accuracy 99.3 %, macro F1 99.3 %, 440 test rows, 22 crops. Immediately add: *"that number is on
   a clean public dataset with 20 rows per class; I don't claim it transfers to a real field."*
4. **Weather (1 min).** Press **Use my current location** (or search a town). Show current
   conditions, feels-like, humidity, wind, 5-day forecast and the "last updated" time. If the key
   is not configured, show the exact message instead - that is the honest-failure behaviour.
5. **Crop guide + market prices (30 s).** `/crops` for general guidance, `/market` for the live
   Agmarknet feed - point at the source line, the feed update time and the retrieved time, then
   filter by state and commodity.
6. **Marketplace → cart → order (2 min).** Add two products, change a quantity, show the server
   -recalculated totals, add an address, place the order. Open the order: payment pending,
   fulfilment tracker, cancel button. If Razorpay is configured, complete a test payment and show
   the order flipping to *confirmed / paid*.
7. **Admin (1.5 min).** Log in as the admin. Show the stats row, edit a product's stock with a
   reason (recorded in `inventory_movements`), open the customer's order, advance its status,
   and open the Payments tab to show provider references with `signatureVerified`.
8. **Assistant (30 s).** Ask "Irrigation planning advice" and then "My tomato leaves have brown
   spots, what do I spray?" - the second answer refuses to diagnose and points to a local expert.
9. **Tests (30 s).** In a terminal: `cd backend && npm test` → 68 passing; from the repo root
   `python -m pytest ml/tests -q` → 10 passing.

**Traps to avoid:** do not claim live weather/payments if keys are missing; market prices do come
from the live data.gov.in feed but with the public sample key only 10 rows per request are
returned - say that out loud; do not say the model "tells you what to grow" - it ranks candidates.

---

## 3. What was verified in this repository

Executed on the development machine during this build (Windows, Node 22, Python 3.13):

| Check | Command / method | Result |
|---|---|---|
| Backend integration tests | `cd backend && npm test` | **68 passing, 0 failing** (~2.5 s) |
| ML service tests | `python -m pytest ml/tests -q` | **10 passing** (~7 s) |
| Frontend production build | `cd frontend && npm run build` | built, no errors |
| Signup → dashboard | Browser: form submit | account created, dashboard rendered |
| Soil analysis (real model) | Browser: 7 values → submit | rice 60.3 %, jute 39 %, analysis saved to history |
| Model info endpoint | Browser: `/soil` "About the model" | `random_forest-20261029`, accuracy 99.3 %, 440 test rows |
| Marketplace + server cart | Browser: add 2 products | cart totals correct, count badge updated |
| Address + order creation | Browser: cart checkout | order `SAT-TPVI2W2B8D` created, `pending_payment`, stock reserved |
| Payments unconfigured | Browser: order page → "Pay now" | HTTP 503 and the explicit "add Razorpay test keys" message; order **not** marked paid |
| Weather unconfigured | Browser: `/weather` → search | explicit "Add OPENWEATHER_API_KEY to backend/.env" message |
| Market prices | Browser: `/market` | live rows from data.gov.in with source + fetch timestamp |
| Admin protection | Browser: farmer account → `/admin` | "restricted to administrators" screen |
| Admin console | Browser: admin login → `/admin` | stats (users 3, pending payment 2, low stock 1), 22 products, order list + detail panel |
| Assistant | Browser: chatbot suggestions | grounded answer on irrigation; refuses diagnosis |

### Not verified in this repository (must be done by you)

| Item | Why | What to do |
|---|---|---|
| Live weather data | no `OPENWEATHER_API_KEY` available here | add a free key, open `/weather`, confirm a timestamp and forecast (triggered action depends on your location) |
| Real Razorpay test payment | no merchant keys available here | follow `RAZORPAY.md` §4 and record the result |
| Razorpay webhook delivery | needs a public URL (ngrok) | follow `RAZORPAY.md` §3 |
| Password-reset email | SMTP not configured | set `SMTP_*`; without it the reset link is logged server-side |
| Severe-weather alerts | needs SMTP/Twilio + a continuously running server | set `ENABLE_WEATHER_SCHEDULER=true` and credentials |
| Production deployment | no hosting accounts | follow `DEPLOYMENT.md` |

---

## 4. Capturing screenshots

Screenshots need a visible browser window (a minimised window is not drawn):

1. Register the dev server in the preview panel: <http://127.0.0.1:5173>.
2. Walk the flow and capture: landing, soil result, weather, marketplace, cart/checkout,
   order detail, admin console.
3. Save them into `docs/screenshots/` as `01-landing.png`, `02-soil-result.png`, … and link them
   from the README.

Only `docs/screenshots/01-landing.png` is included in the repo; the remaining screens are listed
here so you can capture them on your machine.

---

## 5. Likely examiner questions

- *Which model and why?* Random Forest (200 trees) chosen by 5-fold CV macro F1 over Extra Trees,
  Gradient Boosting, Decision Tree, Logistic Regression and KNN; artefacts and metrics are stored
  next to the model.
- *How do you know it is not random?* The split happens before any fitting, evaluation is on 440
  held-out rows with per-class precision/recall/F1 and a confusion matrix, and the service is
  tested for valid, invalid, missing and out-of-range inputs.
- *Are the payments real?* The integration is real and server-verified; the repository ships no
  keys, so it runs in test mode and reports "not configured" until keys are added.
- *What about security?* JWT + `token_version`, bcrypt, helmet, CORS allow-list, rate limits,
  100 kB body cap, parameterised SQL only, ownership checks on every query, admin role enforced
  server-side, sanitised errors, secrets only in env vars - all covered by `tests/security.test.js`.
- *Why SQLite and not Supabase?* Zero-setup and real constraints/transactions for a demo;
  `DEPLOYMENT.md` §2 documents the Postgres/RLS migration path.
- *What would you do next?* Field-validated soil data, regional agro-climatic features, live
  Agmarknet prices, real logistics webhooks, and an LLM-backed assistant with retrieval.
