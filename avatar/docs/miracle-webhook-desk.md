# Miracle live desk (Pine webhook)

Scripts push narrator / TSI-RSI direction / Range / SMC rows on each bar close. Miracle **auto-pulls** webhook + CDP on **Send**.

**Recommended if you use Railway:** [miracle-railway.md](./miracle-railway.md) — no local bridge or tunnel.

## 1. Webhook receiver (pick one)

**A — Railway (recommended)**  
Deploy `xau-story/tv-bridge`, set `TV_BRIDGE_URL=https://….up.railway.app` in `avatar/.env`. See [miracle-railway.md](./miracle-railway.md).

**B — Local**

```powershell
cd C:\Users\Michaelm1\Documents\AI-Projects\avatar
corepack pnpm tv:bridge
```

Leave this running (`http://127.0.0.1:8787`). Set `TV_BRIDGE_URL=http://127.0.0.1:8787`.

Optional secret (query `?secret=…` on the TV webhook URL):

```powershell
$env:WEBHOOK_SECRET = "your-secret"
```

## 2. Update Pine on TradingView

Re-publish / save from disk (sources in `xau-story/`):

- `7H-Fractal.pine` — **Miracle desk → Webhook JSON to Miracle** (default ON)
- `TSI-RSI.pine` — same (webhook uses legacy `desk.tsm` JSON keys)
- `Range-Oscillator-v4.pine` — same
- `SMC-Target-v2.pine` — same

## 3. Public HTTPS URL (TradingView requirement)

TradingView **does not** accept `http://127.0.0.1:8787`:

- Webhooks are sent from **TradingView’s servers**, not your PC — `127.0.0.1` is unreachable.
- Allowed URLs: **`https://…` on port 443** (or `http://…` on port **80** only). Custom ports like `:8787` fail validation.

**Local desk setup:** tunnel your running bridge to HTTPS:

```powershell
# Terminal 1
corepack pnpm tv:bridge

# Terminal 2 (install cloudflared once: winget install Cloudflare.cloudflared)
corepack pnpm tv:tunnel
```

Copy the `https://….trycloudflare.com` URL from the tunnel output.

Optional: set `TV_BRIDGE_PUBLIC_URL=https://….trycloudflare.com` in `.env` so docs/health can reference it (Miracle still reads `http://127.0.0.1:8787/state` locally).

### Tunnel blocked (QUIC / HTTP/2 timeout)

If cloudflared logs `QUIC connection failed`, `HTTP/2 connection is blocked`, or endless `failed to dial to edge`:

1. The default tunnel script already forces **`--protocol http2`** (not QUIC). Stop and run `corepack pnpm tv:tunnel` again.
2. Still failing? Try **localtunnel**: `corepack pnpm tv:tunnel:lt` — use the `https://….loca.lt/webhook` URL.
3. **Prove the bridge locally:** `corepack pnpm tv:webhook:test` then refresh `http://127.0.0.1:8787/state` (should show `desk.tsm`).
4. **Prove the tunnel:** `node scripts/test-tv-webhook.mjs https://YOUR.loca.lt/webhook` — if local test works but this does not, TradingView cannot use that tunnel; try [ngrok](https://ngrok.com) (`ngrok http 8787`) or host `bridge_app.py` on Railway.
5. Corporate firewall: use phone hotspot briefly to test, or deploy `tv-bridge/bridge_app.py` to Railway/your VPS and point TV at that HTTPS URL.

## 4. Create four TradingView alerts

Use the **same HTTPS webhook URL** for all four (path must end with `/webhook`):

| Alert on indicator | Condition | Webhook URL |
|--------------------|-----------|-------------|
| **7H-Fractal** | Any alert() function call | `https://YOUR-TUNNEL.trycloudflare.com/webhook` |
| **TSI-RSI Direction** | Any alert() function call | same |
| **Range Oscillator v4** | Any alert() function call | same |
| **SMC Target v2** | Any alert() function call | same |

- Frequency: **Once per bar close**
- Chart: **3m** XAUUSD with all four scripts on the chart

After each 3m close you should see `[tv-bridge]` lines in the terminal for `7h`, `tsm`, `range`, and `smc` (order may vary). `/state` shows merged `desk.h7`, `desk.tsm`, `desk.range`, `desk.smc`.

## 5. Miracle UI

1. `corepack pnpm dev`
2. Debug Chrome + chart tab (see [tradingview.md](./tradingview.md))
3. **Pull from chart** — snapshot should start with **Live webhook desk**
4. Ask Miracle for a desk read

`/api/health` reports `tradingViewWebhookLive: true` when merged desk data is fresh (under ~15 minutes).

## Notes

- FVG tap **text** alerts from 7H no longer wipe webhook state (bridge ignores non-JSON noise).
- CDP export (lines, labels, plots) still adds context; webhook rows win for narrator/decision/clock.
- For a machine on the internet, tunnel port 8787 or deploy `tv-bridge/bridge_app.py` (e.g. Railway) and point alerts at that URL + `TV_BRIDGE_URL` in `.env`.