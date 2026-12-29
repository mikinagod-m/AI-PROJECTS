# Avatar

Private desk for LiveAvatar Lite sessions. HeyGen renders the video. This app runs the language model, the voice, and the prompt.

Miracle is the first persona. The next one is a sibling folder with its own `avatar.config.json` and `system-prompt.md`. Shared session, model, and voice code stays in `shared/`.

## Run

```powershell
corepack pnpm install
copy .env.example .env
```

Put your LiveAvatar, ElevenLabs, and voice id values in **`.env` only**, not in `.env.example`. The dev server reloads `.env` when it changes.

```powershell
corepack pnpm dev
```

`corepack pnpm` is the same pnpm if the `pnpm` command is not on your PATH yet.

Open http://127.0.0.1:5173. You can send a line before starting a session. That exercises the prompt without spending avatar credits.

`pnpm test` checks prompt wiring, history trimming, and secret redaction.

## Keys

`LIVEAVATAR_API_KEY` comes from [app.liveavatar.com/developers](https://app.liveavatar.com/developers). A legacy HeyGen streaming key is a different credential and is not used.

`LIVEAVATAR_SANDBOX=true` streams the public sandbox avatar and does not spend credits. Set it to `false` and set `MIRACLE_AVATAR_ID` for Miracle's own avatar.

### Language model (Cursor)

By default `LLM_PROVIDER=cursor` and `CURSOR_LLM_TRANSPORT=direct`. The avatar server does **not** call OpenAI or Anthropic directly. It runs the **Cursor Agent CLI** in read-only **ask** mode so Miracle speaks on-air instead of narrating repo tool use.

1. Install the Cursor **Agent CLI** if needed (`corepack pnpm cursor:check` should list models). On Windows it lives under `%LOCALAPPDATA%\cursor-agent`.
2. Sign in the **CLI**, not just the Cursor editor: `corepack pnpm cursor:login`, then `corepack pnpm cursor:check`. Or put `CURSOR_API_KEY` from [cursor.com/settings](https://cursor.com/settings) in `.env`.
3. Run `corepack pnpm dev` and refresh Miracle. When `/api/health` shows `llmConfigured: true`, Send uses your Cursor subscription with Miracle's prompt.

Optional: `CURSOR_LLM_TRANSPORT=proxy` restores the older two-terminal flow (`corepack pnpm cursor:proxy` on port 4646). The proxy uses full agent mode and is a poor fit for spoken avatar lines; prefer **direct**.

Set `LLM_PROVIDER=placeholder` only to verify that `miracle/system-prompt.md` loads without touching Cursor.

Optional env: `CURSOR_MODEL` (default `auto`), `CURSOR_LLM_BASE_URL` when using proxy mode.

Voice needs `ELEVENLABS_API_KEY` and `MIRACLE_ELEVENLABS_VOICE_ID`. Without them, the reply stays text.

### TradingView (browser chart)

To tie Miracle to **7H-Fractal**, **TSI-RSI Direction**, **Range Oscillator v4**, and **SMC Target v2** on your **browser** chart, see [docs/tradingview.md](docs/tradingview.md). Use **Pull from chart** after starting Chrome with remote debugging.

## What not to turn on

Do not add `elevenlabs_agent_config`, `openai_realtime_config`, or any other connector block to the session token. Those hand the conversation to a hosted agent and skip Miracle's prompt.

Lite mode cannot speak from text. The avatar talks only when it receives PCM audio (16-bit, 24 kHz, mono). The browser speech recognizer is push-to-talk so the microphone is not open while Miracle is speaking.

Replace `miracle/system-prompt.md` with the full prompt. The server re-reads it on every turn.

A second persona is a sibling folder with the same two files. The page shows a persona menu once more than one folder is present. No shared code has to change. The folder name and the `id` inside `avatar.config.json` must match, and that file names the env vars for its avatar id and voice id.
