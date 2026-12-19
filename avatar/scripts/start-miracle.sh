#!/usr/bin/env bash
# Miracle desk — Vite (HOST/PORT from avatar/.env)
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v corepack >/dev/null 2>&1; then
  echo "Install Node 20+ then: corepack enable"
  exit 1
fi
PORT=5173
if [ -f .env ]; then
  line=$(grep -E '^PORT=' .env 2>/dev/null | tail -1 || true)
  [ -n "$line" ] && PORT="${line#PORT=}"
fi
echo "Miracle desk → http://127.0.0.1:${PORT} (Ctrl+C to stop)"
if [ -f .env ] && grep -qE '^HOST=0\.0\.0\.0' .env; then
  LAN=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)
  if [ -n "$LAN" ]; then
    echo "Same network → http://${LAN}:${PORT}"
  else
    echo "Same network → http://<this-mac-lan-ip>:${PORT} (set HOST=0.0.0.0 in .env)"
  fi
fi
corepack pnpm dev