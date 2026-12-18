/**
 * POST a sample Miracle desk payload to the tv-bridge (local or Railway).
 * Usage: corepack pnpm tv:webhook:test
 * Optional URL override: node scripts/test-tv-webhook.mjs https://HOST/webhook?secret=…
 */
import { loadEnv } from "../shared/env.mjs";

loadEnv();

function defaultWebhookUrl() {
  const local = "http://127.0.0.1:8787/webhook";
  const base = process.env.TV_BRIDGE_URL?.trim().replace(/\/$/, "");
  if (!base) return local;
  const secret = process.env.WEBHOOK_SECRET?.trim();
  const url = new URL("/webhook", base.endsWith("/") ? base : `${base}/`);
  if (secret) url.searchParams.set("secret", secret);
  return url.toString();
}

const target = process.argv[2] || defaultWebhookUrl();
if (target.includes("railway.app") && !target.includes("secret=")) {
  console.error(
    "Railway has WEBHOOK_SECRET set. Add the same value to avatar/.env as WEBHOOK_SECRET=…",
  );
  process.exit(1);
}

const sample = {
  kind: "miracle_desk",
  layer: "tsm",
  sym: "OANDA:XAUUSD",
  interval: "3",
  c: 3663.1,
  t: Date.now(),
  tsm: {
    decision: "TEST — bridge OK",
    m15: "Bullish",
    trig: "Armed · 55.0",
    rsi: "55.0",
  },
};

const res = await fetch(target, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(sample),
});
const text = await res.text();
console.log(target, res.status, text);
const stateBase =
  target.includes("loca.lt") ? "http://127.0.0.1:8787" : new URL(target).origin;
const state = await fetch(`${stateBase}/state`).then((r) => r.json());
console.log("state.desk.tsm:", state?.desk?.tsm ?? state);