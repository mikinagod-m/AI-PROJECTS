# Miracle on a subdomain (VPS / Hostinger / Railway)

Miracle is the **`avatar/`** Node app (UI + `/api/*`). The **TradingView webhook** stays on **Railway** `tv-bridge` (`TV_BRIDGE_URL`).

## Production run

```bash
cd avatar
corepack pnpm install
corepack pnpm build
HOST=0.0.0.0 PORT=5173 corepack pnpm start
```

Put the same variables as local `.env` on the host (LiveAvatar, Cursor, `TV_BRIDGE_URL`, etc.).

## Hostinger

- **Shared web hosting:** does not run this Node server — use **VPS**, or a **tunnel** to your laptop, or DNS-only pointing elsewhere.
- **Hostinger VPS:** install Node 20, clone `feat/miracle`, build as above, put **Caddy/nginx** in front for HTTPS on `miracle.yourdomain.com`.

## Cursor on the server

Turns need **Cursor Agent** or a **proxy** to a machine where the CLI is signed in. A VPS without that will not speak on Send.

## Chart CDP

Without debug Chrome on the server, use **webhook desk** only (`TV_BRIDGE_URL`). Optional CDP stays on your home PC.