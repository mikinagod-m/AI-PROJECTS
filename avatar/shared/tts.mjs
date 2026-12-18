import { redact, safeProviderDetail } from "./redact.mjs";

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

export function ttsStatus(persona) {
  const voiceId = persona?.voiceIdEnv ? process.env[persona.voiceIdEnv] : "";
  return {
    configured: Boolean(process.env.ELEVENLABS_API_KEY && voiceId),
  };
}

export async function synthesize(persona, text) {
  const voiceId = process.env[persona.voiceIdEnv] || "";
  if (!process.env.ELEVENLABS_API_KEY || !voiceId) {
    return { audioBase64: null, sampleRate: 24000 };
  }
  const model = process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5";
  const url = new URL(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`);
  url.searchParams.set("output_format", "pcm_24000");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "xi-api-key": process.env.ELEVENLABS_API_KEY,
      "Content-Type": "application/json",
      Accept: "application/octet-stream",
    },
    body: JSON.stringify({
      text,
      model_id: model,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    const raw = await response.text();
    let detail = "";
    try {
      detail = JSON.parse(raw)?.detail?.message || JSON.parse(raw)?.detail || "";
    } catch {
      detail = "";
    }
    console.error("elevenlabs rejected the turn", response.status, redact(typeof detail === "string" ? detail : ""));
    const safe = safeProviderDetail(typeof detail === "string" ? detail : "");
    fail(502, safe ? `Voice synthesis failed. ${safe}` : "Voice synthesis failed.");
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length) fail(502, "Voice synthesis returned empty audio.");
  return { audioBase64: bytes.toString("base64"), sampleRate: 24000, byteLength: bytes.length };
}
