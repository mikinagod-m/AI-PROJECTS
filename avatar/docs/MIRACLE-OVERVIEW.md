# Miracle — project overview

Miracle is a **private XAUUSD trading desk** in the **AI-PROJECTS** monorepo (`feat/miracle` branch). It combines:

- Your **TradingView Pine stack** (7H-Fractal, TSI-RSI Direction, Range Oscillator v4, SMC Target v2) as the **source of truth for levels and dashboard rows**
- A **Cursor Agent** turn (read-only **ask** mode) with a custom **system prompt** and optional **session thesis**
- **Live macro context** fetched server-side (Yahoo tape + headlines) on each Send
- Optional **LiveAvatar** video + **ElevenLabs** voice for spoken desk commentary

Pine scripts and webhook infrastructure live in the separate **`xau-story`** repo. Miracle code lives under **`avatar/`**.

---

## What Miracle is for

Miracle is **not** a broker, auto-trader, or signal bot. It is an **on-desk commentator**:

- Reads **webhook desk rows** and/or **Chrome chart pulls** into a **market snapshot**
- Answers in short, spoken-style lines (2–4 sentences) as **Miracle**, a professional gold desk voice
- Applies a **trader operating system** (regime → session → 7H → TSI-RSI direction → Range → SMC → risk) defined in `miracle/system-prompt.md`
- Lets you add **discretionary context** in `miracle/desk-thesis.md` (session bias, events, invalidation story)

You can **Send** text turns **without** starting a LiveAvatar session (no video credits). Video and voice are optional layers.

**Edge-Finder (Review mode)** is separate: paste an MT5 CSV → join to `tv-bridge` **GET /signal-log** → stats + reliability JSON → Miracle narrates (`miracle/review-prompt.md`). No broker API; live desk Send flow unchanged.

---

## Architecture (how one turn works)

```text
┌─────────────────────────────────────────────────────────────────┐
│  Browser UI (Vite, :5173) — log, snapshot, Send, optional video │
└───────────────────────────────┬─────────────────────────────────┘
                                │ POST /api/turn
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│  avatar server (shared/api.mjs)                                 │
│  1. Resolve snapshot (webhook state + optional CDP chart pull)  │
│  2. Append wide context (Yahoo GC/DXY/EUR, 10Y, VIX, silver, RSS)│
│  3. Build messages: system prompt + thesis + snapshot + history   │
│  4. Cursor Agent CLI (--mode ask, read-only) → reply text        │
│  5. Optional ElevenLabs → PCM → LiveAvatar speak (if session live)│
└───────────────────────────────┬─────────────────────────────────┘
                                │
        ┌───────────────────────┼───────────────────────┐
        ▼                       ▼                       ▼
  Railway tv-bridge         Chrome CDP :9222      Cursor Agent CLI
  (TV_BRIDGE_URL/state)     TradingView chart     (cursor:login)
```

### Authoritative data order

1. **Live webhook desk** (Pine `alert()` JSON → `tv-bridge` → `/state`) — **highest priority** for narrator / TSI-RSI / Range / SMC rows and OHLC from alerts  
2. **CDP chart pull** — plots, labels, tables when the graphics API exposes them; fills gaps when webhook is stale  
3. **Wider context** — macro tape and headlines; **must not** replace desk prices  
4. **Desk thesis** — your narrative; if it disagrees with webhook, Miracle should say so  
5. **Conversation history** — prior Q&A; snapshot **replaces** each turn (not accumulated as history)

### Key files

| Path | Role |
|------|------|
| `miracle/system-prompt.md` | Persona rules; re-read every turn |
| `miracle/desk-thesis.md` | Your session plan; appended to system prompt |
| `miracle/avatar.config.json` | Persona id, LLM limits, thesis filename |
| `miracle/tv-stack.json` | Study name patterns for CDP |
| `shared/wide-context.mjs` | Internet macro fetch before each turn |
| `shared/tv-chart.mjs` | CDP pull + Railway `/state` merge |
| `.env` | Secrets and URLs (gitignored) |

---

## Setup functions (checklist)

### 1. Repository and runtime

```bash
cd ~/Documents/AI-PROJECTS   # or your clone path
git fetch origin
git checkout feat/miracle
cd avatar
corepack pnpm install
cp .env.example .env          # fill secrets locally; never commit
```

- **Node 20+**, **pnpm** via `corepack pnpm`
- **Run:** `./scripts/start-miracle.sh` or `corepack pnpm dev`
- **Default URL:** http://127.0.0.1:5173  
- **LAN:** `HOST=0.0.0.0` in `.env` → http://`<lan-ip>`:5173 (see `docs/mac-setup.md`)
- **Health:** `GET /api/health` — expect `llmConfigured`, `tradingViewWebhookLive`, etc.
- **Tests:** `corepack pnpm test`

### 2. Cursor Agent (LLM — required for real replies)

- Install CLI: `curl -fsSL https://cursor.com/install | bash` (Mac) or Windows installer under `%LOCALAPPDATA%\cursor-agent`
- Auth: `corepack pnpm cursor:login` then `corepack pnpm cursor:check` (must list models)  
  Or `CURSOR_API_KEY` in `.env` from [cursor.com/settings](https://cursor.com/settings)
- Default: `LLM_PROVIDER=cursor`, `CURSOR_LLM_TRANSPORT=direct` (single terminal, **ask** mode)
- Optional: `CURSOR_MODEL`, `MIRACLE_TURN_TIMEOUT_SEC` (default 300)

Miracle does **not** use a separate OpenAI/Anthropic API key unless you switch to proxy mode (`CURSOR_LLM_TRANSPORT=proxy` + `corepack pnpm cursor:proxy` — poorer fit for spoken lines).

### 3. LiveAvatar (optional video)

| Variable | Purpose |
|----------|---------|
| `LIVEAVATAR_API_KEY` | From [app.liveavatar.com/developers](https://app.liveavatar.com/developers) |
| `LIVEAVATAR_SANDBOX=true` | Public sandbox avatar; no credits |
| `LIVEAVATAR_SANDBOX=false` + `MIRACLE_AVATAR_ID` | Your custom avatar |

UI: **Start session** → WebRTC video. Do **not** enable hosted agent connectors on the session token (see README).

**Chart-first mode:** `<body class="avatar-off">` in `client/index.html` hides the stage and session buttons; text desk still works.

### 4. ElevenLabs (optional voice)

| Variable | Purpose |
|----------|---------|
| `ELEVENLABS_API_KEY` | TTS API |
| `MIRACLE_ELEVENLABS_VOICE_ID` | Voice id |
| `ELEVENLABS_MODEL` | Default `eleven_flash_v2_5` |

Without voice keys, replies are **text only**. Lite avatar speaks only from **PCM audio** (16-bit, 24 kHz, mono), not browser `speechSynthesis`.

### 5. TradingView webhook desk (recommended)

TradingView alerts must hit **HTTPS** on the public internet (not `127.0.0.1:8787`).

**Recommended — Railway**

1. Deploy `xau-story/tv-bridge` (see `docs/miracle-railway.md`, `docs/miracle-railway-setup.md`)
2. In `avatar/.env`: `TV_BRIDGE_URL=https://….up.railway.app`, `WEBHOOK_SECRET=` (match Railway)
3. Pine on chart: enable **Miracle desk → Webhook** on 7H, TSI-RSI, Range, and SMC
4. Alerts: **Once per bar close**, 3m XAUUSD, webhook URL `https://…/webhook?secret=…`

Miracle reads merged desk via `GET {TV_BRIDGE_URL}/state` on Send and Pull.

**Local alternative:** `corepack pnpm tv:bridge` + tunnel (`tv:tunnel`, ngrok, etc.) — see `docs/miracle-webhook-desk.md`.

### 6. TradingView chart pull (optional CDP)

For pixels/tables not in webhook JSON:

1. Chrome with **remote debugging** port **9222** (debug profile only)
2. Log into TradingView; open **3m XAUUSD** with full stack
3. `.env`: `CDP_HOST`, `CDP_PORT`, optional `TV_BRIDGE_ROOT` → `xau-story/tv-bridge`

Mac example in `docs/mac-setup.md`. UI: **Pull from chart**. Health: `tradingViewChartConnected: true`.

**Pull from chart only works on the machine running Chrome CDP** (not from a phone on LAN).

### 7. Wide context (macro + news)

- Default **on** (`MIRACLE_WIDE_CONTEXT` unset or not `false`)
- Each Send adds Yahoo: gold, DXY, EURUSD, 10Y, VIX, silver + Google News RSS (query adapts to CPI/FOMC/etc. in your question)
- Disable: `MIRACLE_WIDE_CONTEXT=false` if turns time out (server retries desk-only on 504)

### 8. Desk thesis (your edge)

Edit `miracle/desk-thesis.md` before London/NY: bias, events, aligned vs conflict rules. **Use digits only for levels that match today’s webhook.**

### 9. Helper scripts

| Script / command | Purpose |
|------------------|---------|
| `scripts/start-miracle.sh` | Start Vite dev server |
| `corepack pnpm cursor:login` / `cursor:check` | Cursor CLI auth |
| `corepack pnpm tv:webhook:test` | POST test payload to webhook URL |
| `corepack pnpm review:demo` | Edge-Finder smoke test (local bridge on :8791 if :8787 is down, seed + stats) |
| `corepack pnpm review:demo -- --remote` | Same against `TV_BRIDGE_URL` (needs `/signal-log` on Railway) |
| `GET /api/webhook-desk` | Desk freshness for UI/debug |

---

## How to use the UI

| Action | Behavior |
|--------|----------|
| **Send** | Auto-refresh snapshot (webhook + CDP if connected) + wide context → LLM reply |
| **Pull from chart** | Preview snapshot without a full turn; marks manual edits until pull again |
| Edit snapshot textarea | **Freezes** auto-pull until you Pull again (`contextDirty`) |
| **Hold to talk** | Browser STT where supported (often missing on iOS Chrome — type instead) |
| **Clear conversation** | Trims chat history; snapshot independent |
| Mobile | Viewport-fit layout; snapshot/setup collapsible unless `avatar-off` |
| LAN phone | `HOST=0.0.0.0`; chart pull still on host Mac |

---

## Limitations

| Area | Limitation |
|------|------------|
| **LLM** | Cursor Agent **ask** mode — no tools, no live web browsing during the reply; internet = server pre-fetch only |
| **Prices** | Miracle must not invent levels; thin snapshot → it should say what’s missing |
| **Health vs auth** | `/api/health` can show `llmConfigured: true` while CLI is logged out in edge cases — verify with `cursor:check` |
| **TradingView** | CDP may omit table cells; webhook is the reliable path for full narrator rows |
| **TradingView alerts** | Require public HTTPS; tunnels can fail on strict networks — Railway is more stable |
| **Chart pull** | Host-local only; LAN clients see webhook + wide context, not your Chrome tab |
| **Latency** | Wide context + long prompts + slow model → timeouts; increase `MIRACLE_TURN_TIMEOUT_SEC` |
| **Voice / video** | Credits, session setup, ElevenLabs + LiveAvatar keys; avatar-off mode disables UI only |
| **Mobile** | iOS Chrome often has no speech recognition; horizontal scroll fixed but keyboard shrinks viewport |
| **Not in scope** | Order execution, position sizing in lots, regulated advice, 24/7 unattended hosting without Cursor on the host |

---

## Recommendations

### Data pipeline

1. **Run Railway tv-bridge** and keep `WEBHOOK_SECRET` in sync with Pine alert URLs.  
2. Chart: **3m XAUUSD**, all four scripts visible; alerts **once per bar close**.  
3. Keep **debug Chrome** on the chart for Pull when webhook is delayed or you need CDP-only fields.  
4. Before session open, update **`desk-thesis.md`** and confirm `/api/health` shows `tradingViewWebhookLive: true`.

### Operating the desk

1. **Pull or Send** after large moves; webhook age appears in snapshot header.  
2. Ask stack-style questions (7H → TSI-RSI → Range → SMC; scout vs full stack; pass on conflict).  
3. Use **wide context** for macro veto (DXY, yields, headlines), not for entry prices.  
4. Prefer **`CURSOR_LLM_TRANSPORT=direct`** and a capable `CURSOR_MODEL` for hard scenario questions.

### Security and hygiene

1. Never commit **`.env`**; rotate keys if exposed.  
2. `WEBHOOK_SECRET` on query string — use Railway env + TV alert URL consistently.  
3. `HOST=0.0.0.0` exposes the desk on LAN only — do not port-forward to the internet without auth.

### Development

1. `corepack pnpm test` before pushing persona/pipeline changes.  
2. Persona changes: edit `miracle/system-prompt.md` / `desk-thesis.md` — no redeploy except dev server reload.  
3. Pine changes: **`xau-story`** repo, republish to TradingView, keep webhook JSON compatible with `tv-bridge`.

---

## Related docs

| Doc | Topic |
|-----|--------|
| [README.md](../README.md) | Quick start, keys, personas |
| [mac-setup.md](./mac-setup.md) | Mac clone, run, LAN, Chrome CDP |
| [tradingview.md](./tradingview.md) | Chart stack, CDP daily use |
| [miracle-webhook-desk.md](./miracle-webhook-desk.md) | Pine alerts, tunnel, local bridge |
| [miracle-railway.md](./miracle-railway.md) | Railway deploy |
| [hosting-subdomain.md](./hosting-subdomain.md) | Production `pnpm start` |

---

## Quick health reference

```bash
curl -s http://127.0.0.1:5173/api/health | python3 -m json.tool
```

| Field | Meaning |
|-------|---------|
| `llmConfigured` | Cursor path ready for Send |
| `liveAvatarConfigured` | LiveAvatar key (+ avatar id if not sandbox) |
| `tradingViewWebhookLive` | Railway/local bridge `/state` fresh |
| `tradingViewChartConnected` | Chrome CDP reachable |
| `wideContext` | Macro/news block enabled |

---

*Branch: `feat/miracle`. App path: `AI-PROJECTS/avatar`. Pine/webhook: `xau-story`.*