# Miracle desk webhook on Railway

Use Railway for **TradingView → webhook → `/state`**. Your PC only runs **`pnpm dev`** (+ debug Chrome if you want CDP chart lines). No local `tv:bridge` or tunnel.

## 1. Deploy `tv-bridge` on Railway

**Root directory:** `xau-story/tv-bridge` (this folder contains `Dockerfile` and `railway.toml`).

1. Railway → **New project** → **Deploy from GitHub** (or CLI) pointing at your repo.
2. Set the service **root path** to `xau-story/tv-bridge` (or deploy only that folder).
3. Variables (service → Variables):

   | Variable | Value |
   |----------|--------|
   | `WEBHOOK_SECRET` | Long random string you choose |
   | `PORT` | Leave unset — Railway sets this |
   | `HOST` | `0.0.0.0` (optional; default is fine) |

4. Deploy. Note the public URL, e.g. `https://miracle-tv-bridge-production-xxxx.up.railway.app`.

5. Smoke test:
   - `https://YOUR-APP.up.railway.app/health` → text OK
   - `https://YOUR-APP.up.railway.app/state` → `connected: false` until the first alert

**Redeploy** after pulling updates to `core.py` / `bridge_app.py` (Miracle desk merge logic).

## 2. TradingView alerts (4×)

Same URL on each stack indicator (**7H-Fractal**, **TSI-RSI Direction**, **Range Oscillator v4**, **SMC Target v2**):

- Condition: **Any alert() function call**
- Frequency: **Once per bar close**
- Webhook URL:

```text
https://YOUR-APP.up.railway.app/webhook?secret=YOUR_WEBHOOK_SECRET
```

(Omit `?secret=…` only if you left `WEBHOOK_SECRET` unset on Railway — not recommended.)

After a **3m close**, open `https://YOUR-APP.up.railway.app/state` — you should see `desk.h7`, `desk.tsm`, `desk.range`, `desk.smc`.

## 3. Miracle `.env` (local)

In `avatar/.env`:

```env
TV_BRIDGE_URL=https://YOUR-APP.up.railway.app
```

No `http://127.0.0.1:8787`. Restart `pnpm dev` after saving.

**Send** auto-pulls webhook data from Railway + CDP from your chart when debug Chrome is up.

## 4. What runs locally

| Always | Sometimes |
|--------|-----------|
| `corepack pnpm dev` | Debug Chrome + TV chart (CDP labels/plots) |
| | `pnpm cursor:login` if Cursor auth lapses |

You do **not** need: `pnpm tv:bridge`, `pnpm tv:tunnel`, or localtunnel.

## 5. Already on Railway?

If you have an older service (e.g. `xau-bot-production-….up.railway.app`):

1. Redeploy from current `tv-bridge` code.
2. Set `TV_BRIDGE_URL` to that host in `avatar/.env`.
3. Update the three TV alert URLs to `https://…/webhook?secret=…`.

`/api/health` → `tradingViewWebhookLive: true` when `/state` on Railway is fresh (~15 min).