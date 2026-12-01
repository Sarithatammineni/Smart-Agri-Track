# Run guide — Smart Agri Track (local preview)

Three processes are needed: the ML service (port 8001), the API (port 5000) and the Vite UI
(port 5173). The UI proxies `/api` to 5000, so the ports must match.

## Reproducing the artifacts a fresh checkout needs

1. `cd smart-agri-track/backend && npm ci`
2. `cd smart-agri-track/frontend && npm ci`
3. ML service: `python -m pip install -r smart-agri-track/ml/requirements.txt`
   (a trained model already ships in `smart-agri-track/ml/artifacts/`; retrain only if you change the
   dataset with `npm run ml:train` from `backend/`).
4. Optional env: copy `smart-agri-track/backend/.env.example` to `smart-agri-track/backend/.env` and
   fill in what you have. Every key is optional:
   - no `OPENWEATHER_API_KEY` → weather uses Open-Meteo (keyless, still live data)
   - no `DATAGOV_API_KEY` → market prices use the public sample key / keyless public feed
   - no `RAZORPAY_*` → checkout returns an explicit 503 instead of faking a payment
   - `JWT_SECRET` falls back to a development value with a logged warning.

## Running the servers

Use `127.0.0.1` for the ML and API services; Vite listens on `localhost:5173` (IPv6 `::1`).

```bash
# 1. ML service (cold start ~40s: it loads the model before accepting traffic)
cd smart-agri-track/ml && python -m uvicorn app.main:app --host 127.0.0.1 --port 8001

# 2. API
cd smart-agri-track/backend && node server.js

# 3. UI
cd smart-agri-track/frontend && npm run dev
```

Port rules: the backend uses `BACKEND_PORT`, then a *usable* `PORT`, then 5000. `PORT=0` is ignored
on purpose, because it would move the API to a random port while the Vite proxy kept calling 5000 —
that mismatch made every page fail to load its data. `frontend/vite.config.js` applies the same rule.

Health checks:

```bash
curl -s localhost:5000/api/health            # database + ML + weather provider
curl -s "localhost:5000/api/health?deep=1"   # also pings the ML service
curl -s localhost:8001/health                # ML model ready
```

## Test commands

```bash
cd smart-agri-track/backend && npm test      # 70 backend tests
cd smart-agri-track/backend && npm run ml:test
cd smart-agri-track/frontend && npm run build
```
