# Deployment guide

Three deployables - frontend (static), backend API (long-running Node process), ML service
(Python/uvicorn). Nothing here has been executed for you: the repository contains no hosting
accounts or credentials, so every step below is a manual action you perform.

## 0. Before you deploy

```bash
cd backend && npm install && npm test        # 68 tests must pass
cd .. && pip install -r ml/requirements.txt && python -m pytest ml/tests -q
cd frontend && npm install && npm run build
```

Checklist:

- [ ] `JWT_SECRET` generated: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
- [ ] `DATABASE_PATH` points at a **persistent volume**
- [ ] `CORS_ORIGINS` lists the exact frontend origin(s), no wildcards
- [ ] `APP_BASE_URL` is the public frontend URL (used in password-reset links)
- [ ] `ML_SERVICE_URL` points at the deployed ML service
- [ ] `OPENWEATHER_API_KEY`, `RAZORPAY_*` set as secrets in the host, not in the repo
- [ ] `.env` files are git-ignored (`backend/.gitignore`, `frontend/.gitignore`)

---

## 1. ML service (deploy first - the backend calls it)

Any container host works, e.g. Render / Railway / Fly.io.

```dockerfile
# ml/Dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY train ./train
COPY app ./app
COPY data ./data
RUN python train/train.py          # bake the artifact into the image
EXPOSE 8001
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
```

- Health check: `GET /health` → `{"status":"ok","modelReady":true}`.
- Bake the model into the image (or mount `artifacts/` from a volume) so cold starts do not retrain.
- Keep the service private if possible; if it is public, note that it has no authentication.

## 2. Backend API

Render/Railway/Fly/VPS. Requires **a persistent disk** for SQLite and a long-running process if
you want the severe-weather scheduler.

```bash
# typical build/run commands
npm ci --omit=dev
npm start                     # node server.js
```

- Mount a volume at `/data` and set `DATABASE_PATH=/data/agritrack.db`.
- Schema and sample catalogue are created automatically on first boot (idempotent).
- Create the administrator: `npm run create-admin -- you@example.com "<password>" "Your Name"` or
  set `ADMIN_EMAIL` / `ADMIN_PASSWORD` once and restart.
- Health check path: `/api/health`.
- Ship the `backend/assets/products` folder with the server process - product photographs are read
  from disk and served at `/api/products/:id/image`. Missing files degrade to generated artwork,
  they do not break the catalogue.
- Set `NODE_ENV=production` so a missing/short `JWT_SECRET` fails fast and HSTS is enabled.
- Serverless platforms (Vercel/Netlify functions, Lambda) **will not** work as-is: no disk, no
  scheduler, and the webhook needs a persistent process.

### Switching to Postgres/Supabase

SQLite is deliberately chosen for a zero-setup demo. For multi-instance hosting:

1. Port `backend/migrations/001_init.sql` to Postgres (`SERIAL`/`TEXT` ids, `TIMESTAMPTZ`,
   `BIGINT` paise, `NUMERIC`).
2. Replace `node:sqlite` calls in `src/db/index.js` and the services with a Postgres client
   (`pg`/`postgres.js`) or Supabase's client.
3. Add Row-Level Security mirroring the service-layer checks: `user_id = auth.uid()` on
   `farms`, `addresses`, `soil_analyses`, `carts`, `cart_items`, `orders`, `order_items`,
   `payments`; catalogue write policies restricted to an admin role.
4. Keep `inventory_movements` append-only and wrap checkout in a serialisable transaction.

## 3. Frontend

Static build from `frontend/`:

```bash
npm ci
npm run build          # → frontend/dist
```

Vercel/Netlify/Cloudflare Pages settings:

- Build command `npm run build`, publish directory `dist`.
- SPA rewrite: all paths → `/index.html` (React Router handles `/soil`, `/orders/:id`, …).
- API routing: either set a proxy/rewrite from `/api/*` to the backend origin, or serve the API on
  the same domain via a reverse proxy. The client uses relative `/api` URLs, so a rewrite is the
  least-configuration option.
- Add the deployed origin to the backend's `CORS_ORIGINS` even when proxying (webhooks and direct
  API calls).

## 4. Environment variables per environment

| Variable | Preview | Production |
|---|---|---|
| `NODE_ENV` | `development` or `production` | `production` |
| `JWT_SECRET` | any long random value | long random value, rotated on incident |
| `DATABASE_PATH` | `/data/preview.db` | `/data/agritrack.db` |
| `CORS_ORIGINS` | preview frontend URL | production frontend URL |
| `ML_SERVICE_URL` | preview ML service | production ML service |
| `OPENWEATHER_API_KEY` | optional (Open-Meteo used when unset) | optional |
| `DATAGOV_API_KEY` | recommended | required |
| `RAZORPAY_*` | **test** keys + test webhook | **live** keys + live webhook |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | optional | set once, then remove |

## 5. Post-deploy verification

1. `GET https://<api>/api/health` → `status: ok`, `database: ok`, `paymentsConfigured: true`.
2. `GET https://<api>/api/health?deep=1` → `ml: "ok"` (proves the ML service is reachable).
3. Sign up on the deployed frontend; run one soil analysis and check the crop ranking appears.
4. Place one test order and complete one Razorpay test-mode payment (see `RAZORPAY.md`).
5. Confirm the webhook logs `status: processed` in `payment_webhook_events`.
6. Confirm a second account cannot read the first account's orders or analyses (404).
7. Check `GET /admin` is unreachable for a non-admin account.
8. Open `/market`: the source line should read `data.gov.in - Agmarknet daily price feed`. If it reads the tgkagro fallback, the data.gov.in key is missing or throttled.

## 6. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Weather page: "not configured" | `OPENWEATHER_API_KEY` missing, or the backend was not restarted |
| Weather returns 502/503 | Upstream OpenWeatherMap error/rate limit - the message distinguishes these |
| Payments return 503 | `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` missing |
| Market page shows the "public aggregate feed" notice | `DATAGOV_API_KEY` missing or the shared sample key is rate limited - register a free key at data.gov.in |
| Market page returns 503 | Both live feeds unreachable - the message names the failing provider |
| Webhook returns 400 "Invalid webhook signature" | Secret mismatch, or a proxy that re-writes the body (must be passed through raw) |
| Soil analysis returns 503 | ML service down/unreachable - check `ML_SERVICE_URL` and `?deep=1` |
| `JWT_SECRET must be set…` on boot | Production mode with a short/missing secret - set a 48-byte random value |
| Orders fail with "insufficient stock" | Another checkout consumed stock; the cart re-checks and adjusts |
| Password reset email never arrives | SMTP not configured - the link is written to the server log instead |
| Alerts never fire | `ENABLE_WEATHER_SCHEDULER=true` requires a long-running process, farm coordinates and email/SMS credentials |
| Data disappears after redeploy | `DATABASE_PATH` was not on a persistent volume |
