# Miracle on macOS

## Pull

```bash
cd ~/Documents/AI\ Projects   # your AI Projects folder
git fetch origin
git checkout feat/miracle
cd avatar
```

## One-time setup

```bash
corepack enable
corepack pnpm install
cp .env.example .env   # then paste keys from your PC .env (never commit .env)
corepack pnpm cursor:login
corepack pnpm cursor:check
```

## Run

```bash
chmod +x scripts/start-miracle.sh
./scripts/start-miracle.sh
# or: corepack pnpm dev
```

Open http://127.0.0.1:5173

## TradingView (optional CDP)

Quit Chrome, then:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9222 \
  --user-data-dir="$HOME/Chrome-TV-Debug" \
  "https://www.tradingview.com/chart/"
```

In `.env` set `TV_BRIDGE_URL` (Railway), `WEBHOOK_SECRET`, and optionally:

```env
TV_BRIDGE_ROOT=/Users/YOU/Documents/AI Projects/xau-story/tv-bridge
CDP_HOST=127.0.0.1
CDP_PORT=9222
```

Pine scripts and webhook alerts: see `docs/miracle-railway-setup.md`.