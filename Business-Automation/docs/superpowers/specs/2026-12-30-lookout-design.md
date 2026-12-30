# Lookout — v1 design

Working name: **Lookout**. Change anytime; do not treat the name as a brand lock.

Date: 2026-12-30  
Status: approved; implementation plan next

## 1. Product

Lookout is a **hybrid camera intelligence product** for **small sites** (office, shop, warehouse). A shop owner sees live cameras, **asks questions in chat**, and gets **in-app + email alerts**. Video stays on site. The cloud sees **events and short clips** only.

House/lab is **site #1** for development. First paying customer is a small site, not a consumer home app.

This spec is **v1 only**. Voice, face enrollment, 3D maps, billing, and native mobile are out of scope until the v1 loop is reliable.

## 2. Decisions (locked)

| Topic | Choice |
|---|---|
| Topology | Hybrid: site agent + Railway console |
| Orchestration | No n8n; app calls email and LLM directly |
| Customer | Small site; house is first site |
| Data leaving site | Events + short clips only; full recordings stay on site |
| v1 UX | Chat + live cameras + alerts |
| Alerts | In-app inbox + email |
| NVR | Frigate on site; we do not write our own recorder |
| Cloud host | Railway |
| DNS | Hostinger → Railway |

## 3. Goals

v1 is done when all of the following work on site #1, on the customer domain:

1. Owner signs in.
2. Site agent shows **online**.
3. At least one Frigate/RTSP camera appears on **Live**.
4. Owner asks “who came in last?” and gets **text + camera name + timestamp + clip**.
5. A watch rule “person after 20:00” produces an **inbox item and an email** with snapshot.

Non-goals for v1: voice, named faces, 3D map, billing, multi-org agencies, WhatsApp/Telegram, public camera URLs, storing full recordings in the cloud.

## 4. Architecture

Two runtimes, one product.

### 4.1 Cloud (Railway)

- **Next.js** app: console UI + HTTP API.
- **Postgres**: users, orgs, sites, cameras, events metadata, chat, watch rules, alerts. No video blobs in Postgres.
- **Clip store**: S3-compatible in production (`LOOKOUT_S3_*` env: Cloudflare R2 or equivalent). Local disk in development. **Max clip 20 seconds**. **TTL 48 hours**, then delete.
- **Vision LLM**: OpenAI-compatible Chat Completions with image/video frames. Default model: `gpt-4o`. Provider and key from env (`LOOKOUT_VISION_API_KEY`). Swap to Gemini by env without a rewrite.
- **Email**: Resend by default (`RESEND_API_KEY`). Optional SMTP env if Resend is unused. Same payload as inbox: one-line summary + link to alert in console.

Hostinger is **DNS only**: `app.<domain>` (and apex/www if desired) CNAME/A to Railway. No app hosting on Hostinger.

### 4.2 Site (mini PC / NAS)

Docker Compose:

1. **Frigate** — RTSP ingest, recording to local disk, object detection (person / vehicle / animal).
2. **Lookout agent** (Python) — outbound HTTPS only.

The shop firewall does **not** open inbound ports. The agent:

- Registers with a **site device token** created in the console.
- Heartbeats every 30 seconds (`online` if last heartbeat < 90 seconds).
- Forwards Frigate events that match watch rules (or all person/vehicle/animal events for chat search).
- On chat request from cloud: pulls the matching clip from Frigate, uploads it, then the API runs vision on that clip.

Live view: proxied via the agent (go2rtc/Frigate stream). Cameras are never given a public URL.

### 4.3 Trust

- Users: email + password, session cookies (`Secure`, `HttpOnly`, `SameSite=Lax`).
- One **organization** per owner in v1. Owner can use one site.
- Agent auth: `Authorization: Bearer <site_device_token>`. Token shown once at install; hashed at rest.
- LLM never receives full archives—only the requested clip and structured event metadata.

## 5. Product surfaces

Four screens. Responsive web; no native app in v1.

1. **Sign in** — email + password. No social login in v1.
2. **Live** — camera grid for the selected site. Click camera: live view + recent events. Agent down → cameras **offline** (not infinite spinner). Single camera RTSP down → that camera **offline**, others stay up.
3. **Ask** — site-scoped chat. Every successful answer includes text, camera name, time, clip. If unsupported or no footage: explicit failure (see §7). Identity is always **unidentified** in v1 (“a person”, not a name).
4. **Watch + inbox** — create rule: cameras + class (person | vehicle | animal) + schedule (e.g. after 20:00 local site timezone). Match → inbox row + email. Email failure does not drop the inbox row; retry email.

**First-run:** create site → reveal Docker install + token → owner adds camera RTSP URLs in the console → agent writes Frigate camera config and reloads → camera appears on Live. No hand-editing Frigate YAML for the happy path.

## 6. Data model (v1)

- `User` — email, password hash, org_id  
- `Organization` — name  
- `Site` — name, timezone, org_id  
- `SiteDevice` — site_id, token_hash, last_heartbeat_at  
- `Camera` — site_id, frigate_name, display_name, status  
- `Event` — site_id, camera_id, label, start_at, end_at, snapshot_url (clip store, optional)  
- `Clip` — event_id or query_id, object_key, duration_s, expires_at  
- `Conversation` / `Message` — site-scoped chat  
- `WatchRule` — site_id, camera_ids, labels, schedule  
- `Alert` — rule_id, event_id, body, created_at  
- `AlertDelivery` — alert_id, channel (`email` | `inbox`), status, last_error  

Clip files are not queryable after TTL; metadata may remain with `clip_expired`.

## 7. Failures

| Failure | Owner-facing behavior |
|---|---|
| Agent / site internet down | Cameras **offline**. Chat: “Site unreachable.” |
| One RTSP camera down | That camera **offline**. |
| LLM timeout or error | “Couldn’t analyse that clip. Try again.” Never invent people or actions. |
| Email send fails | Alert remains in inbox; email retried. |
| No matching footage | “No matching event in that window” + cameras searched. |
| Clip missing / expired | Same as no matching footage; do not re-fetch from site unless the user asks again. |

Chat must not hallucinate identity, lock state, or events that are not in metadata or vision output. If vision is uncertain, say so.

## 8. Chat contract

Input: natural language + `site_id`.

Cloud:

1. Parse intent (last person, last vehicle, time window, camera hint) with a **text** model; no images yet.
2. Query `Event` rows for that site (and agent if live lookup needed).
3. If an event matches, request clip from agent (or use cached clip).
4. Send **sampled frames** (not a 20s raw dump if API allows images) + event JSON to vision model.
5. Reply with answer + clip player.

If step 2 finds nothing, skip vision and return the no-match message.

## 9. Implementation boundaries

Keep units small:

- `apps/web` — Next.js console + API  
- `apps/agent` — Python agent  
- `deploy/site` — Docker Compose (Frigate + agent)  
- `docs/` — this spec and later plan  

Do not put Frigate source in the repo. Pin a Frigate image tag in compose.

## 10. Testing (v1)

- API: auth, heartbeat online/offline, watch-rule match → alert row.
- Chat: no-event path returns no-match copy; LLM failure returns the analysis-error copy (mock LLM).
- Agent: token rejected; heartbeat; clip upload size/duration rejected over 20s.
- Manual on site #1: the five “v1 is done” checks in §3.

## 11. Later (not this spec)

Voice on the same chat API; face enrollment; 3D map; billing; Telegram/WhatsApp; multi-site orgs; mobile apps.
