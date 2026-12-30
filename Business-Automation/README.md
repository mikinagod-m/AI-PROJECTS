# Lookout

Hybrid camera console: Next.js + Postgres on Railway, Frigate + Python agent on site. The agent is outbound-only (no inbound ports).

## Cloud (Railway)

Point Hostinger DNS at Railway: CNAME `app` → your Railway service hostname. Set `LOOKOUT_APP_URL` to `https://app.<your-domain>`.

Copy `apps/web/.env.example` into Railway variables:

- `LOOKOUT_VISION_API_KEY`
- `LOOKOUT_APP_URL`
- `DATABASE_URL`
- `RESEND_API_KEY`
- `SESSION_SECRET`
- `LOOKOUT_S3_ENDPOINT`, `LOOKOUT_S3_BUCKET`, `LOOKOUT_S3_ACCESS_KEY`, `LOOKOUT_S3_SECRET_KEY`

Deploy from `apps/web` (`Dockerfile` + `railway.toml`). Run `npx prisma db push` (or migrate) against `DATABASE_URL` once.

## Site (Frigate + agent)

1. Register on `https://app.<your-domain>` and create a site. Copy the device token (shown once).
2. Copy `deploy/site/.env.example` to `deploy/site/.env` and set `LOOKOUT_API_URL` plus `LOOKOUT_SITE_TOKEN`. `FRIGATE_URL` defaults to `http://frigate:5000`.
3. From `deploy/site`: `docker compose up -d`. Frigate image is pinned to `ghcr.io/blakeblackshear/frigate:0.14.1`.
4. Add each camera’s RTSP URL in the console. The agent writes Frigate config and pushes a JPEG snapshot every 5s (max 500KB) to the cloud. Live shows the latest snapshot.

Full recordings stay on site. Heartbeat every 30s; event poll every 5s; camera config every 60s.
