import { loadEnv } from "./env.mjs";
import { listPersonas, loadPersona, publicPersona } from "./personas.mjs";
import { llmStatus, completeTurn, cursorLlmReadiness } from "./llm.mjs";
import { ttsStatus, synthesize } from "./tts.mjs";
import { liveAvatarStatus, mintLiteSession } from "./liveavatar.mjs";
import {
  pullTradingViewSnapshot,
  resolveTurnSnapshot,
  probeTradingViewCdp,
  probeTvBridgeWebhook,
  fetchTvBridgeState,
  deskQuoteFromState,
  deskTickerFromWebhookState,
  cdpSetupSteps,
} from "./tv-chart.mjs";
import { formatDeskUpdatedLine, freshAgeSeconds } from "./snapshot-time.mjs";
import { redact } from "./redact.mjs";
import { buildWideContextBlock, wideContextEnabled } from "./wide-context.mjs";
import { runEdgeReview } from "./review.mjs";

loadEnv();

function send(res, status, body) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(payload);
}

function readJson(req, limit = 64_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        const error = new Error("That request is too large.");
        error.status = 413;
        finish(reject, error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) {
        finish(resolve, {});
        return;
      }
      try {
        finish(resolve, JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        const error = new Error("The request body must be JSON.");
        error.status = 400;
        finish(reject, error);
      }
    });
    req.on("error", (error) => finish(reject, error));
  });
}

export async function handleApi(req, res) {
  loadEnv();
  const url = new URL(req.url || "/", "http://localhost");
  const method = req.method || "GET";
  try {
    if (method === "GET" && url.pathname === "/api/health") {
      const llm = llmStatus();
      const healthPersona = loadPersona(String(url.searchParams.get("persona") || "miracle"));
      const avatar = liveAvatarStatus(healthPersona);
      let llmConfigured = llm.configured;
      let cursorTransport;
      let cursorProxyUp;
      let cursorAgentAuthenticated = true;
      const tvProbes = Promise.all([probeTradingViewCdp(), probeTvBridgeWebhook()]);
      if (llm.provider === "cursor") {
        const readiness = await cursorLlmReadiness({ quick: true });
        cursorTransport = readiness.transport;
        cursorProxyUp = readiness.proxyUp;
        cursorAgentAuthenticated = readiness.agentAuthenticated;
        llmConfigured =
          cursorAgentAuthenticated &&
          (readiness.transport === "direct" || readiness.proxyUp === true);
      }
      const [tradingViewChartConnected, tradingViewWebhookLive] = await tvProbes;
      send(res, 200, {
        ok: true,
        llmProvider: llm.provider,
        llmConfigured,
        cursorTransport: llm.provider === "cursor" ? cursorTransport : undefined,
        cursorProxyUp: llm.provider === "cursor" ? cursorProxyUp : undefined,
        cursorAgentAuthenticated:
          llm.provider === "cursor" ? cursorAgentAuthenticated : undefined,
        cursorProxyRoot: llm.provider === "cursor" ? llm.proxyRoot : undefined,
        liveAvatarConfigured: avatar.configured,
        sandbox: avatar.sandbox,
        liveAvatarAvatarId: avatar.avatarId,
        liveAvatarUsesCustomAvatar: avatar.usesCustomAvatar,
        liveAvatarIgnoresCustomBecauseSandbox: avatar.ignoresCustomAvatarBecauseSandbox,
        liveAvatarCustomIdSet: avatar.customAvatarConfigured,
        liveAvatarSandboxEnv: process.env.LIVEAVATAR_SANDBOX ?? "(unset)",
        tradingViewChartConnected,
        tradingViewWebhookLive,
        wideContext: wideContextEnabled(),
      });
      return;
    }
    if (method === "GET" && url.pathname === "/api/webhook-desk") {
      const state = await fetchTvBridgeState();
      const received = state?.bridge_received_at;
      send(res, 200, {
        ok: Boolean(state?.desk),
        deskUpdatedLine: state ? formatDeskUpdatedLine(state) : null,
        ageSeconds: received ? freshAgeSeconds(received) : null,
        quote: deskQuoteFromState(state),
        ticker: deskTickerFromWebhookState(state),
        state,
      });
      return;
    }
    if (method === "GET" && url.pathname === "/api/chart/pull") {
      const persona = String(url.searchParams.get("persona") || "miracle");
      const result = await pullTradingViewSnapshot(persona);
      if (!result.ok) {
        send(res, 502, {
          error: result.error,
          setup: result.setup || cdpSetupSteps(),
          debugTargets: result.debugTargets,
        });
        return;
      }
      send(res, 200, result);
      return;
    }
    if (method === "GET" && url.pathname === "/api/personas") {
      send(res, 200, {
        personas: listPersonas().map((persona) => ({
          ...publicPersona(persona),
          voiceConfigured: ttsStatus(persona).configured,
        })),
      });
      return;
    }
    if (method === "POST" && url.pathname === "/api/session") {
      const body = await readJson(req);
      const persona = loadPersona(String(body.persona || "miracle"));
      const session = await mintLiteSession(persona);
      send(res, 200, {
        persona: publicPersona(persona),
        sandbox: session.sandbox,
        avatarId: session.avatarId,
        avatarSource: session.avatarSource,
        sessionToken: session.sessionToken,
      });
      return;
    }
    if (method === "POST" && url.pathname === "/api/review") {
      const body = await readJson(req, 2_000_000);
      const csvText = typeof body.csv === "string" ? body.csv : typeof body.csvText === "string" ? body.csvText : "";
      if (!csvText.trim()) {
        send(res, 400, { error: "Paste or upload broker CSV as csv or csvText." });
        return;
      }
      const fromMs = body.fromMs != null ? Number(body.fromMs) : undefined;
      const toMs = body.toMs != null ? Number(body.toMs) : undefined;
      const narrate = body.narrate !== false;
      const question = typeof body.question === "string" ? body.question : "";
      try {
        const result = await runEdgeReview({
          csvText,
          fromMs: Number.isFinite(fromMs) ? fromMs : undefined,
          toMs: Number.isFinite(toMs) ? toMs : undefined,
          narrate,
          question,
        });
        if (result.error && !result.stats) {
          send(res, 400, result);
          return;
        }
        send(res, 200, result);
      } catch (error) {
        const timedOut = error?.message?.includes("timed out");
        send(res, timedOut ? 504 : error.status || 502, {
          error: error.message || "Review failed.",
        });
      }
      return;
    }
    if (method === "POST" && url.pathname === "/api/turn") {
      const started = Date.now();
      const body = await readJson(req, 256_000);
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) {
        send(res, 400, { error: "Type or say something first." });
        return;
      }
      if (text.length > 2000) {
        send(res, 400, { error: "Keep a turn under 2000 characters." });
        return;
      }
      const persona = loadPersona(String(body.persona || "miracle"));
      const clientContext = typeof body.context === "string" ? body.context : "";
      const contextDirty = body.contextDirty === true;
      const autoPull = body.autoPull !== false;
      const snapshotPromise = resolveTurnSnapshot(persona.id, clientContext, {
        autoPull,
        contextDirty,
      });
      const widePromise =
        wideContextEnabled() && !contextDirty
          ? buildWideContextBlock(text).catch((error) => {
              console.error(redact(error.message || "wide context failed"));
              return "";
            })
          : Promise.resolve("");
      const [snapshot, wide] = await Promise.all([snapshotPromise, widePromise]);
      const baseContext = snapshot.context;
      let context = baseContext;
      if (wide.trim()) context = `${baseContext}${wide}`;

      let reply;
      try {
        reply = await completeTurn({
          persona,
          history: body.history,
          userText: text,
          context,
        });
      } catch (turnError) {
        const retryable =
          turnError?.status === 504 && wide.trim() && context !== baseContext;
        if (!retryable) throw turnError;
        console.error(redact("turn timed out with wide context — retrying desk-only"));
        reply = await completeTurn({
          persona,
          history: body.history,
          userText: text,
          context: baseContext,
        });
      }
      let audio = { audioBase64: null, sampleRate: 24000 };
      try {
        audio = await synthesize(persona, reply.text);
      } catch (voiceError) {
        console.error(redact(voiceError.message || "voice error"));
        if (voiceError.status && voiceError.status !== 502) throw voiceError;
      }
      console.log(
        `turn persona=${persona.id} provider=${reply.provider} in=${text.length} out=${reply.text.length} audio=${audio.byteLength || 0} ms=${Date.now() - started}`,
      );
      send(res, 200, {
        persona: publicPersona(persona),
        provider: reply.provider,
        text: reply.text,
        audioBase64: audio.audioBase64,
        sampleRate: audio.sampleRate,
        voiceConfigured: ttsStatus(persona).configured,
        snapshot: context,
        snapshotRefreshed: snapshot.refreshed,
        snapshotSkippedDirty: snapshot.skippedBecauseDirty,
        snapshotWarning: snapshot.warning,
      });
      return;
    }
    send(res, 404, { error: "No such API route." });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    const status = timedOut ? 504 : error.status || 500;
    const detail = status >= 500 && status !== 502 ? error.stack || error.message : error.message;
    console.error(redact(detail || "api error"));
    if (!res.writableEnded && !res.headersSent) {
      const message = timedOut
        ? "The provider took too long. Ask a shorter question or try again."
        : error.message || "Request failed.";
      send(res, status, { error: message });
    }
  }
}

export function avatarApiPlugin() {
  return {
    name: "avatar-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split("?")[0] || "";
        if (!path.startsWith("/api/")) {
          next();
          return;
        }
        await handleApi(req, res);
      });
    },
  };
}
