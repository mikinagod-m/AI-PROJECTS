import { buildMessages, toOpenAIMessages } from "./history.mjs";
import { probeCursorAgentAuth } from "./cursor-cli.mjs";
import { completeViaCursorAgent, cursorTurnTimeoutMs } from "./cursor-agent-turn.mjs";
import { redact, safeProviderDetail } from "./redact.mjs";

const DEFAULT_CURSOR_API_ROOT = "http://127.0.0.1:4646";

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

export function cursorApiRoot() {
  const raw = (process.env.CURSOR_LLM_BASE_URL || DEFAULT_CURSOR_API_ROOT).trim();
  return raw.replace(/\/+$/, "").replace(/\/v1$/i, "");
}

export function cursorChatCompletionsUrl() {
  return `${cursorApiRoot()}/v1/chat/completions`;
}

export async function probeCursorLlm(timeoutMs = 2500) {
  try {
    const response = await fetch(`${cursorApiRoot()}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function cursorLlmTransport() {
  return (process.env.CURSOR_LLM_TRANSPORT || "direct").toLowerCase();
}

export async function cursorLlmReadiness({ quick = false } = {}) {
  const transport = cursorLlmTransport();
  const agentAuthenticated = await probeCursorAgentAuth(quick ? 4_000 : 20_000);
  if (transport === "proxy") {
    const proxyUp = await probeCursorLlm();
    return { transport, proxyUp, agentAuthenticated };
  }
  return { transport, proxyUp: null, agentAuthenticated };
}

export function llmStatus() {
  const provider = (process.env.LLM_PROVIDER || "cursor").toLowerCase();
  if (provider === "placeholder") {
    return { provider, configured: true };
  }
  if (provider === "cursor") {
    return {
      provider,
      configured: true,
      transport: cursorLlmTransport(),
      proxyRoot: cursorApiRoot(),
    };
  }
  return { provider, configured: false };
}

export async function completeTurn({ persona, history, userText, context }) {
  const built = buildMessages({
    systemPrompt: persona.systemPrompt,
    context,
    history,
    userText,
    maxTurns: persona.maxTurns,
  });
  const status = llmStatus();
  if (status.provider === "placeholder") {
    const snapshot = String(context || "").trim();
    const snapshotNote = snapshot
      ? ` Snapshot loaded (${snapshot.length} characters).`
      : " No market snapshot.";
    return {
      provider: status.provider,
      text: `Placeholder model is on. I received ${userText.trim().length} characters, and Miracle's prompt is loaded (${persona.systemPrompt.length} characters).${snapshotNote} Set LLM_PROVIDER=cursor and start the local Cursor LLM proxy to get a real read.`,
    };
  }
  if (status.provider === "cursor") return completeCursor(persona, built);
  fail(500, "LLM_PROVIDER must be cursor or placeholder.");
}

async function completeCursor(persona, built) {
  const model =
    persona.model || process.env.CURSOR_MODEL || process.env.CURSOR_LLM_MODEL || "auto";
  if (cursorLlmTransport() === "direct") {
    try {
      const text = await completeViaCursorAgent(toOpenAIMessages(built), {
        model,
        timeoutMs: cursorTurnTimeoutMs(),
      });
      return { provider: "cursor", text };
    } catch (error) {
      const detail = safeProviderDetail(error.message || "");
      const timedOut = error?.message?.includes("timed out");
      fail(
        error.status || (timedOut ? 504 : 502),
        detail
          ? `Cursor rejected the turn. ${detail}`
          : error.message,
      );
    }
  }

  if (!(await probeCursorLlm())) {
    fail(
      502,
      "The Cursor LLM proxy is not reachable. Start it on your machine (see README) or set CURSOR_LLM_TRANSPORT=direct.",
    );
  }

  const headers = { "Content-Type": "application/json" };
  const proxyKey = process.env.CURSOR_LLM_API_KEY || process.env.CURSOR_API_KEY;
  if (proxyKey?.trim()) headers.Authorization = `Bearer ${proxyKey.trim()}`;

  const response = await fetch(cursorChatCompletionsUrl(), {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      temperature: persona.temperature,
      max_tokens: persona.maxTokens,
      stream: false,
      messages: toOpenAIMessages(built),
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const payload = await readJson(response);
  if (!response.ok) {
    const message = payload?.error?.message || payload?.message || "";
    console.error("cursor llm rejected the turn", response.status, redact(message));
    const detail = safeProviderDetail(message);
    const authHint =
      /cli exited without producing|authentication required/i.test(message)
        ? " Run `corepack pnpm cursor:login`, or set CURSOR_API_KEY in .env and restart the proxy."
        : "";
    fail(
      502,
      detail
        ? `Cursor rejected the turn. ${detail}${authHint}`
        : `Cursor rejected the turn. Check the proxy logs and that agent login finished.${authHint}`,
    );
  }
  const text = payload?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) {
    fail(502, "Cursor returned an empty reply.");
  }
  return { provider: "cursor", text: text.trim() };
}

async function readJson(response) {
  const raw = await response.text();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}