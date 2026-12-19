import { loadEnv } from "./env.mjs";
import { tvBridgeBaseUrl } from "./tv-chart.mjs";

loadEnv();

export async function fetchSignalLog({ fromMs, toMs, layer, timeoutMs = 30_000 } = {}) {
  const base = tvBridgeBaseUrl();
  if (!base) throw new Error("TV_BRIDGE_URL is not set in .env");
  const url = new URL("/signal-log", `${base}/`);
  url.searchParams.set("from", String(fromMs ?? 0));
  url.searchParams.set("to", String(toMs ?? Date.now()));
  if (layer) url.searchParams.set("layer", layer);
  const response = await fetch(url.toString(), {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`signal-log HTTP ${response.status}: ${text.slice(0, 200)}`);
  }
  const data = await response.json();
  return data.rows || [];
}

export function symbolsMatch(a, b) {
  const norm = (s) =>
    String(s || "")
      .toUpperCase()
      .replace(/^OANDA:/, "")
      .replace(/^FX:/, "");
  return norm(a) === norm(b) || norm(a).includes(norm(b)) || norm(b).includes(norm(a));
}