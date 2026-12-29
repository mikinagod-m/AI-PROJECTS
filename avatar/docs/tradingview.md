# Link Miracle to TradingView (browser)

Miracle does not embed TradingView. It reads **context from your open chart tab** and puts that text into **Market snapshot** (replacing the previous snapshot each pull). Your Pine scripts stay the source of truth on the chart.

## Stack (your scripts)

| Script | Role on desk |
|--------|----------------|
| **7H-Fractal** (`xau-story/7H-Fractal.pine`) | 7H session structure, SMT vs DXY, narrator table (1H bias → 15m setup → 3m trigger) |
| **TSI-RSI Direction** (`xau-story/TSI-RSI.pine`) | 15m bias, 3m RSI, TSI conviction — CONFIRMED / chop / exhaustion call |
| **Range Oscillator v4** (`xau-story/Range-Oscillator-v4.pine`) | Pace / range clock, ±100 envelope |
| **SMC Target v2** (`xau-story/SMC-Target-v2.pine`) | HTF bias, turn grade, killzone / DXY context |

Study name patterns live in `miracle/tv-stack.json`.

## Recommended layout

1. **Symbol:** XAUUSD (or your broker’s gold symbol).
2. **Chart timeframe:** **3m** (matches TSI-RSI 3m RSI lane and 7H 3m entry lane).
3. **Indicators on chart:** all four scripts above; leave **dashboard / narrator / clock** visible on screen before you pull.
4. In Miracle: **Send** auto-refreshes the snapshot (webhook + chart when connected). Use **Pull from chart** to preview, or edit the snapshot by hand (edits skip auto-pull until you pull again).

## Browser connection (Chrome CDP)

Miracle talks to Chrome over **remote debugging** (default port **9222**), same pattern as `xau-story/tv-bridge`.

### One-time setup

1. Close normal Chrome (only one debug profile should own port 9222).
2. From `xau-story/tv-bridge`, run:

   ```powershell
   .\start-chrome-debug.ps1
   ```

3. In that Chrome window: log into **TradingView**, open your saved layout with the four scripts.
4. In the avatar project:

   ```powershell
   corepack pnpm install
   corepack pnpm dev
   ```

5. Optional env in `avatar/.env`:

   ```env
   CDP_HOST=127.0.0.1
   CDP_PORT=9222
   TV_BRIDGE_ROOT=C:\Users\Michaelm1\Documents\AI-Projects\xau-story\tv-bridge
   ```

   If `TV_BRIDGE_ROOT` points at `tv-bridge` with a `.venv`, pulls use Python `cdp_reader` first; otherwise Miracle uses its built-in Node CDP client.

### Daily use

- Keep the **chart tab** open in debug Chrome (not the TV homepage).
- Click **Pull from chart** on Miracle before a desk read.
- `/api/health` reports `tradingViewChartConnected: true` when a `tradingview.com/chart` tab is visible to CDP.

## What gets read today

- Symbol, timeframe, last loaded bar OHLC  
- Which stack studies are on the chart  
- **Pine plot / data-window values** (e.g. TSI-RSI direction score, Range Oscillator reading)  
- **Pine `table.new()` cells** when TradingView exposes them via the chart graphics API (7H narrator, TSI-RSI direction grid, Range clock, SMC tables)

If a pull only shows plot lines and not narrator rows, Miracle still has partial facts (RSI, oscillator) but will not invent the missing table. Restart `pnpm dev` after updates, click the chart once, then **Pull from chart** again.

## Live desk webhook (recommended)

For the full **7H narrator + TSI-RSI direction + Range clock + SMC** in Miracle, use Pine `alert()` JSON → local webhook. Step-by-step: **[miracle-webhook-desk.md](./miracle-webhook-desk.md)**.

```powershell
corepack pnpm tv:bridge    # port 8787
```

Then tunnel to **HTTPS** (`corepack pnpm tv:tunnel`) — TradingView rejects localhost and non‑80/443 ports. Use `https://…/webhook` in alerts (see [miracle-webhook-desk.md](./miracle-webhook-desk.md)).

## Other links (optional)

| Approach | Best for |
|----------|----------|
| **TradingView Desktop + tvcontrol MCP** | `data_get_pine_tables` / labels when Desktop CDP is running |
| **Fix `xau-tv-bridge` MCP in Cursor** | Same CDP reads from the agent (`get_tv_live_dashboard`) |

## API

- `GET /api/chart/pull?persona=miracle` — returns `{ snapshot, meta }` or `502` with `setup` steps.

Pine sources on disk: `C:\Users\Michaelm1\Documents\AI-Projects\xau-story\`.