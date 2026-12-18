#!/usr/bin/env bash
# Miracle desk — Vite on http://127.0.0.1:5173
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v corepack >/dev/null 2>&1; then
  echo "Install Node 20+ then: corepack enable"
  exit 1
fi
echo "Miracle desk → http://127.0.0.1:5173 (Ctrl+C to stop)"
corepack pnpm dev