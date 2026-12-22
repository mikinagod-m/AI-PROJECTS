# Paste into Cursor on your Mac

```markdown
Set up the Miracle desk app on this Mac inside my existing "AI Projects" folder.

## Goal
Run Miracle at http://127.0.0.1:5173 — LiveAvatar + Cursor Agent + Railway TradingView webhook desk (same as my Windows PC).

## Git
1. `cd` to my AI Projects monorepo (folder name may be "AI Projects" under Documents).
2. If not cloned: `git clone https://github.com/mikinagod-m/AI-PROJECTS.git` then `cd AI-PROJECTS`.
3. `git fetch origin`
4. `git checkout feat/miracle`
5. `git pull origin feat/miracle`
6. All Miracle code is under `avatar/` — read `avatar/docs/mac-setup.md` and `avatar/README.md`.

## Do NOT commit secrets
- Copy `avatar/.env.example` → `avatar/.env`
- I will paste keys from my PC `.env` manually, OR ask me once for: LIVEAVATAR_API_KEY, MIRACLE_AVATAR_ID, LIVEAVATAR_SANDBOX, TV_BRIDGE_URL, WEBHOOK_SECRET, ELEVENLABS_* if used, CURSOR_API_KEY optional.
- Never commit `.env`.

## Install & run
1. Node 20+: `node -v`
2. `corepack enable`
3. `cd avatar`
4. `corepack pnpm install`
5. `corepack pnpm cursor:login` then `corepack pnpm cursor:check` (must list models)
6. `chmod +x scripts/start-miracle.sh`
7. Start: `./scripts/start-miracle.sh` or `corepack pnpm dev`
8. Verify: `curl -s http://127.0.0.1:5173/api/health | head -c 500` — expect `llmConfigured: true` and `tradingViewWebhookLive: true` when Railway is up.

## .env paths (Mac)
Set in `avatar/.env` after I provide values:
- `TV_BRIDGE_URL` (Railway bridge URL)
- `WEBHOOK_SECRET=` (match Railway)
- Optional CDP: `CDP_HOST=127.0.0.1`, `CDP_PORT=9222`
- Optional: `TV_BRIDGE_ROOT=` absolute path to `xau-story/tv-bridge` if that sibling folder exists

## TradingView (optional CDP)
If I want Pull from chart: quit Chrome, then start debug Chrome per `avatar/docs/mac-setup.md`, log into TradingView, XAU 3m with 7H / TSI-RSI / Range / SMC. Webhook alerts still point at Railway — same URLs as PC.

## Tests
From `avatar/`: `corepack pnpm test` — all should pass.

## Out of scope unless I ask
- Do not merge to feat/pch1-stock-risk
- xau-story Pine changes are a different repo (`mikinagod-m/xau-story`)

When done, give me: exact paths used, whether health check passed, and anything blocked on missing keys.
```