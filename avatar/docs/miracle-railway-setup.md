# Step-by-step: Railway tv-bridge + Miracle

Your domain (from Networking):  
`https://xau-story-production-bf03.up.railway.app`

Goal: `/health` returns tv-bridge text (not 404), TradingView posts to `/webhook`, Miracle reads `/state` on Send.

---

## Part A — Point Railway at `tv-bridge`

1. Open [Railway](https://railway.com) → project **xau-story** → service **`>_ xau-story`**.
2. Tab **Settings** → sidebar **Build** (or **Source**).
3. **Connect repo** (GitHub) if not connected — branch you deploy from (e.g. `main`).
4. **Root directory** — set exactly one of these (depends what repo Railway sees):

   | Railway connected to | Root directory |
   |----------------------|----------------|
   | Whole `AI-Projects` repo | `xau-story/tv-bridge` |
   | Repo that is only `xau-story` | `tv-bridge` |

5. **Builder:** Dockerfile (should pick up `Dockerfile` + `railway.toml` in that folder).
6. **Start command:** leave empty (Dockerfile `CMD` runs `python bridge_app.py`).

7. Tab **Variables** → **+ New variable**:
   - `WEBHOOK_SECRET` = pick a long random string (save it for TradingView URLs).

8. Tab **Deployments** → **Deploy** / **Redeploy** → wait until **Success** and service shows **online**.

9. **Verify in browser:**
   - https://xau-story-production-bf03.up.railway.app/health  
     → should include `tv-bridge OK` and mention `/webhook`
   - https://xau-story-production-bf03.up.railway.app/state  
     → JSON; `connected: false` until first TV alert is OK

**If you still get 404:** open failed/success deploy → **View logs**. Common fixes:
- Wrong root directory (no `bridge_app.py` in build context).
- Build crashed — fix log error and redeploy.

**If you already run another app on this service** (signals, MT5, etc.): do **not** replace it. Instead: **+ New** → **Empty service** in the same project, connect same repo, root `xau-story/tv-bridge`, add a **new** public domain, use that URL below.

---

## Part B — TradingView (four alerts)

Chart: **XAUUSD 3m**, scripts **7H-Fractal**, **TSI-RSI Direction**, **Range Oscillator v4**, **SMC Target v2** (Miracle webhook ON in each Pine).

Create **four** alerts (one per indicator):

| Field | Value |
|-------|--------|
| Condition | **Any alert() function call** |
| Frequency | **Once per bar close** |
| Webhook URL | `https://xau-story-production-bf03.up.railway.app/webhook?secret=PASTE_WEBHOOK_SECRET` |

Enable the **Webhook URL** checkbox on each alert.

After **one 3m bar closes**, refresh:  
https://xau-story-production-bf03.up.railway.app/state  
You want `desk.h7`, `desk.tsm`, `desk.range`, `desk.smc` inside `desk`.

---

## Part C — Wire Miracle on your PC

1. Edit `C:\Users\Michaelm1\Documents\AI-Projects\avatar\.env`:

   ```env
   TV_BRIDGE_URL=https://xau-story-production-bf03.up.railway.app
   ```

   (No trailing slash, no `/webhook`.)

2. Stop old local bridge/tunnel if any (not needed anymore).

3. Start Miracle only:

   ```powershell
   cd C:\Users\Michaelm1\Documents\AI-Projects\avatar
   corepack pnpm dev
   ```

4. Open http://127.0.0.1:5173/api/health — look for `tradingViewWebhookLive: true` after `/state` has fresh desk data.

5. **Send** a line — snapshot auto-refreshes (webhook from Railway + CDP if debug Chrome is open).

---

## Part D — What stays running

| Always on PC | On Railway 24/7 |
|--------------|-----------------|
| `pnpm dev` while using Miracle | `tv-bridge` service |
| Optional: debug Chrome + TV chart for extra CDP lines | TradingView alerts |

You do **not** need: `pnpm tv:bridge`, `pnpm tv:tunnel`, or localtunnel.

---

## Quick checklist

- [ ] `/health` works (not 404)
- [ ] `WEBHOOK_SECRET` set on Railway
- [ ] 3 TV alerts → same webhook URL with `?secret=`
- [ ] `TV_BRIDGE_URL` in `avatar/.env`
- [ ] `pnpm dev` restarted
- [ ] `/state` shows desk after 3m close
- [ ] Miracle Send includes **Live webhook desk** in snapshot