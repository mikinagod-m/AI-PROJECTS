import { redact, safeProviderDetail } from "./redact.mjs";

// Public sandbox avatar from the LiveAvatar Lite quickstart.
const SANDBOX_AVATAR_ID = "dd73ea75-1218-4ef3-92ce-606d5f7fbc0a";

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

export function liveAvatarStatus(persona) {
  const sandbox = (process.env.LIVEAVATAR_SANDBOX ?? "true") !== "false";
  const customId = persona?.avatarIdEnv
    ? String(process.env[persona.avatarIdEnv] || "").trim()
    : "";
  const avatarId = sandbox ? SANDBOX_AVATAR_ID : customId;
  return {
    configured: Boolean(process.env.LIVEAVATAR_API_KEY),
    sandbox,
    avatarId,
    usesCustomAvatar: !sandbox && Boolean(customId),
    ignoresCustomAvatarBecauseSandbox: sandbox && Boolean(customId),
    customAvatarConfigured: Boolean(customId),
  };
}

export function resolveLiveAvatarId(persona) {
  const sandbox = (process.env.LIVEAVATAR_SANDBOX ?? "true") !== "false";
  const customId = String(process.env[persona.avatarIdEnv] || "").trim();
  if (sandbox) return { sandbox, avatarId: SANDBOX_AVATAR_ID, source: "sandbox_default" };
  if (customId) return { sandbox, avatarId: customId, source: persona.avatarIdEnv };
  return { sandbox, avatarId: "", source: "missing" };
}

export async function mintLiteSession(persona) {
  const key = process.env.LIVEAVATAR_API_KEY;
  if (!key) fail(400, "Set LIVEAVATAR_API_KEY in .env before starting a session.");
  const resolved = resolveLiveAvatarId(persona);
  const { sandbox, avatarId } = resolved;
  if (!avatarId) {
    fail(
      400,
      `Set ${persona.avatarIdEnv} in .env to your LiveAvatar avatar id, and LIVEAVATAR_SANDBOX=false. Sandbox mode always uses LiveAvatar's public test avatar.`,
    );
  }
  const body = {
    mode: "LITE",
    avatar_id: avatarId,
    is_sandbox: sandbox,
  };
  const maxSeconds = Number(process.env.LIVEAVATAR_MAX_SESSION_SECONDS);
  if (Number.isFinite(maxSeconds) && maxSeconds > 0) body.max_session_duration = maxSeconds;

  const response = await fetch("https://api.liveavatar.com/v1/sessions/token", {
    method: "POST",
    headers: {
      "X-API-KEY": key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const raw = await response.text();
  let payload = {};
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    payload = {};
  }
  const token = payload?.data?.session_token;
  const okCode = payload.code === 100 || payload.code === 1000;
  if (!response.ok || !okCode || typeof token !== "string" || !token) {
    const message = payload?.message || payload?.detail?.[0]?.msg || "";
    console.error("liveavatar token failed", response.status, redact(message));
    const detail = safeProviderDetail(message);
    fail(502, detail ? `Could not start a LiveAvatar session. ${detail}` : "Could not start a LiveAvatar session.");
  }
  return {
    sessionToken: token,
    sessionId: payload.data.session_id || "",
    sandbox,
    avatarId,
    avatarSource: resolved.source,
  };
}
