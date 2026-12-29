import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadEnv, projectRoot } from "./env.mjs";
import {
  formatAgeWords,
  formatDeskUpdatedLine,
  formatReceivedClock,
  freshAgeSeconds,
} from "./snapshot-time.mjs";

const sharedDir = path.dirname(fileURLToPath(import.meta.url));

function miracleReadJs() {
  const file = path.join(sharedDir, "tv-chart-read.browser.js");
  return fs.readFileSync(file, "utf8").trim();
}

function cdpConfig() {
  loadEnv();
  return {
    host: process.env.CDP_HOST || "127.0.0.1",
    port: Number(process.env.CDP_PORT || "9222"),
  };
}

function loadTvStack(personaId) {
  const file = path.join(projectRoot, personaId, "tv-stack.json");
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function tvBridgeRoot() {
  loadEnv();
  if (process.env.TV_BRIDGE_ROOT?.trim()) {
    return path.resolve(process.env.TV_BRIDGE_ROOT.trim());
  }
  const sibling = path.resolve(projectRoot, "..", "xau-story", "tv-bridge");
  return fs.existsSync(path.join(sibling, "cdp_reader.py")) ? sibling : null;
}

export function tvBridgeBaseUrl() {
  loadEnv();
  const fromEnv = process.env.TV_BRIDGE_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  return "http://127.0.0.1:8787";
}

export async function fetchTvBridgeState(timeoutMs = 2500) {
  const base = tvBridgeBaseUrl();
  try {
    const response = await fetch(`${base}/state`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data?.desk && data?.connected === false) return null;
    return data;
  } catch {
    return null;
  }
}

export async function probeTvBridgeWebhook(timeoutMs = 1200) {
  const state = await fetchTvBridgeState(timeoutMs);
  if (!state?.desk) return false;
  const age = state.age_seconds;
  if (typeof age === "number" && age < 600) return true;
  return Boolean(state.desk?.h7 || state.desk?.tsm || state.desk?.range || state.desk?.smc);
}

function roundPrice(n) {
  if (n == null || !Number.isFinite(Number(n))) return null;
  return Math.round(Number(n) * 100) / 100;
}

function webhookOhlcFromState(state) {
  const bar = state?.bar;
  if (bar && bar.c != null) {
    return {
      o: roundPrice(bar.o),
      h: roundPrice(bar.h),
      l: roundPrice(bar.l),
      c: roundPrice(bar.c),
      t: bar.t,
    };
  }
  if (state?.c != null) {
    return { c: roundPrice(state.c), t: state.t };
  }
  return null;
}

export function shortDeskSymbol(sym) {
  if (sym == null || sym === "") return null;
  const s = String(sym).trim();
  const colon = s.indexOf(":");
  return colon >= 0 ? s.slice(colon + 1) : s;
}

/** Live desk header: webhook last close beats chart CDP last bar. */
export function deskTickerFromWebhookState(state) {
  if (!state || typeof state !== "object") return null;
  const close = webhookOhlcFromState(state)?.c;
  if (close == null) return null;
  const tf = state.stStr ?? state.interval;
  const ageSeconds =
    state.bridge_received_at != null
      ? freshAgeSeconds(state.bridge_received_at)
      : typeof state.age_seconds === "number"
        ? Math.round(state.age_seconds)
        : null;
  return {
    symbol: shortDeskSymbol(state.sym),
    timeframe: tf != null && tf !== "" ? String(tf) : null,
    price: close,
    ageSeconds,
  };
}

/** Last desk close from tv-bridge /state (webhook bar). */
export function deskQuoteFromState(state) {
  if (!state || typeof state !== "object") return null;
  const bar = webhookOhlcFromState(state);
  const price = bar?.c ?? roundPrice(state.c);
  if (price == null) return null;
  const ticker = deskTickerFromWebhookState(state);
  return {
    price,
    symbol: ticker?.symbol || shortDeskSymbol(state.sym || state.symbol) || "XAUUSD",
    o: bar?.o ?? null,
    h: bar?.h ?? null,
    l: bar?.l ?? null,
    interval: ticker?.timeframe ?? state.interval ?? null,
    ageSeconds: ticker?.ageSeconds ?? null,
  };
}

function barSummaryFromList(bars) {
  if (!bars?.length) return null;
  let hi = bars[0].h ?? bars[0].c;
  let lo = bars[0].l ?? bars[0].c;
  for (const b of bars) {
    if (b.h != null) hi = Math.max(hi, b.h);
    if (b.l != null) lo = Math.min(lo, b.l);
  }
  const first = bars[0];
  const last = bars[bars.length - 1];
  const open = first.o ?? first.c;
  const lastClose = last.c;
  if (open == null || lastClose == null) return null;
  const change = lastClose - open;
  return {
    bars: bars.length,
    high: roundPrice(hi),
    low: roundPrice(lo),
    range: roundPrice(hi - lo),
    netChange: roundPrice(change),
    lastClose: roundPrice(lastClose),
  };
}

function enrichRawFromWebhook(raw) {
  const state = raw?.webhookState;
  if (!state) return raw;
  const closed = webhookOhlcFromState(state);
  if (!closed) return raw;
  if (closed.o != null) {
    raw.lastBar = closed;
    const prior = (state.recent_bars || [])
      .filter((b) => b?.c != null)
      .map((b) => ({
        o: roundPrice(b.o),
        h: roundPrice(b.h),
        l: roundPrice(b.l),
        c: roundPrice(b.c),
        t: b.t,
      }));
    const recentBars = [...prior, closed];
    raw.recentBars = recentBars;
    raw.barSummary = barSummaryFromList(recentBars);
  }
  return raw;
}

function appendWebhookOhlc(lines, bridgeState) {
  const bar = webhookOhlcFromState(bridgeState);
  if (!bar) return false;
  if (bar.o != null && bar.h != null && bar.l != null) {
    lines.push(
      `[Chart bar — webhook last close] O ${bar.o} H ${bar.h} L ${bar.l} C ${bar.c}`,
    );
  } else if (bar.c != null) {
    lines.push(`Webhook last close: ${bar.c}`);
  }
  const recent = bridgeState?.recent_bars;
  if (recent?.length) {
    lines.push("[Prior bars O/H/L/C — webhook history]");
    for (const b of recent.slice(-8)) {
      if (b.c == null) continue;
      lines.push(
        `  ${b.o ?? "—"} / ${b.h ?? "—"} / ${b.l ?? "—"} / ${roundPrice(b.c)}`,
      );
    }
  }
  return true;
}

function appendWebhookDesk(lines, bridgeState) {
  const desk = bridgeState?.desk;
  if (!desk) return false;
  lines.push("", "Live webhook desk (Pine alert() — authoritative):");
  const h7 = desk.h7;
  if (h7) {
    lines.push("[7H narrator]");
    for (const key of ["bias", "location", "setup", "trigger", "adr", "action"]) {
      if (h7[key]) lines.push(`  ${key.toUpperCase()}: ${h7[key]}`);
    }
    const day = h7.day;
    if (day && (day.high != null || day.low != null)) {
      lines.push("[Trading day — London 7H / 1H ADR window]");
      if (day.open != null) lines.push(`  Open: ${day.open}`);
      if (day.high != null && day.low != null) {
        lines.push(`  High: ${day.high} · Low: ${day.low}`);
      }
      if (day.range != null) lines.push(`  Day range: ${day.range}`);
      if (bridgeState.c != null) lines.push(`  Last: ${bridgeState.c}`);
      if (day.adrPct != null) lines.push(`  ADR used: ${day.adrPct}%`);
    }
  }
  const tsm = desk.tsm;
  if (tsm) {
    const tsmHdr =
      tsm.header && String(tsm.header).toLowerCase().includes("tsi")
        ? "[TSI-RSI direction]"
        : "[TSM dashboard]";
    lines.push(tsmHdr);
    if (tsm.header) lines.push(`  ${tsm.header}`);
    for (const [label, key] of [
      ["15m", "m15"],
      ["3m Trig", "trig"],
      ["Decision", "decision"],
      ["ARM", "arm"],
      ["Next", "next"],
      ["SL swing", "sl"],
      ["Watch", "watch"],
    ]) {
      if (tsm[key]) lines.push(`  ${label}: ${tsm[key]}`);
    }
    if (tsm.rsi != null) lines.push(`  RSI: ${tsm.rsi}`);
  }
  const rng = desk.range;
  if (rng) {
    lines.push("[Range oscillator]");
    lines.push(
      `  ${rng.clock ?? "—"} · osc ${rng.osc ?? "—"} · ${rng.pace ?? ""} · edgeHold ${rng.edgeHold ?? "0"}`,
    );
  }
  const smc = desk.smc;
  if (smc) {
    lines.push("[SMC Target v2]");
    for (const [label, key] of [
      ["Bias", "bias"],
      ["Trend", "trend"],
      ["DXY", "correlation"],
      ["Session", "session"],
      ["Volatility", "volatility"],
      ["Delta", "delta"],
      ["Last printed", "printed"],
      ["Last attempt", "attempt"],
      ["Why", "why"],
      ["Watch", "watch"],
      ["Range osc", "rangeOsc"],
      ["Turn", "turn"],
      ["Decision", "decision"],
    ]) {
      if (smc[key]) lines.push(`  ${label}: ${smc[key]}`);
    }
  }
  appendWebhookOhlc(lines, bridgeState);
  if (bridgeState.sym) {
    lines.push(`Webhook symbol: ${bridgeState.sym} @ ${bridgeState.interval ?? "?"}`);
  }
  if (bridgeState.bridge_received_at) {
    const ageSec =
      freshAgeSeconds(bridgeState.bridge_received_at) ?? bridgeState.age_seconds;
    const clock = formatReceivedClock(bridgeState.bridge_received_at);
    const age = ageSec != null ? ` (${formatAgeWords(ageSec)})` : "";
    lines.push(`Webhook received: ${clock}${age}`);
  }
  return true;
}

function tryPythonPull() {
  const root = tvBridgeRoot();
  if (!root) return null;
  const py =
    process.platform === "win32"
      ? path.join(root, ".venv", "Scripts", "python.exe")
      : path.join(root, ".venv", "bin", "python");
  if (!fs.existsSync(py)) return null;
  const code = `
import json
from cdp_reader import read_live_chart
print(json.dumps(read_live_chart()))
`;
  const { host, port } = cdpConfig();
  const run = spawnSync(py, ["-c", code], {
    cwd: root,
    env: { ...process.env, CDP_HOST: host, CDP_PORT: String(port) },
    encoding: "utf8",
    timeout: 20_000,
  });
  if (run.status !== 0) return null;
  try {
    return JSON.parse(run.stdout.trim());
  } catch {
    return null;
  }
}

async function listCdpTargets() {
  const { host, port } = cdpConfig();
  const response = await fetch(`http://${host}:${port}/json/list`, {
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error(`CDP list failed (${response.status})`);
  return response.json();
}

function pickChartTarget(targets) {
  return targets.find((t) => String(t.url || "").includes("tradingview.com/chart")) || null;
}

async function evalOnChart(wsUrl, expression) {
  const { default: WebSocket } = await import("ws");
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let msgId = 1;
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error("CDP evaluate timed out"));
    }, 15_000);

    const send = (method, params) =>
      new Promise((res, rej) => {
        const id = msgId++;
        const payload = { id, method, params };
        const onMessage = (raw) => {
          const data = JSON.parse(raw.toString());
          if (data.id === id) {
            ws.off("message", onMessage);
            if (data.error) rej(new Error(data.error.message || "CDP error"));
            else res(data.result);
          }
        };
        ws.on("message", onMessage);
        ws.send(JSON.stringify(payload));
      });

    ws.on("open", async () => {
      try {
        await send("Runtime.enable");
        await send("Page.enable");
        await send("Page.bringToFront");
        const result = await send("Runtime.evaluate", {
          expression,
          returnByValue: true,
          awaitPromise: true,
        });
        clearTimeout(timer);
        ws.close();
        if (result?.exceptionDetails) {
          reject(new Error(JSON.stringify(result.exceptionDetails).slice(0, 400)));
          return;
        }
        resolve(result?.result?.value);
      } catch (error) {
        clearTimeout(timer);
        ws.close();
        reject(error);
      }
    });
    ws.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function pullViaNodeCdp() {
  const targets = await listCdpTargets();
  const target = pickChartTarget(targets);
  if (!target) {
    return {
      connected: false,
      error: "No tradingview.com/chart tab in the debug Chrome session.",
      debugTargets: targets.slice(0, 6).map((t) => t.url),
      setup: cdpSetupSteps(),
    };
  }
  const data = await evalOnChart(target.webSocketDebuggerUrl, miracleReadJs());
  if (!data || typeof data !== "object") {
    return { connected: false, error: "Unexpected CDP payload", chart_url: target.url };
  }
  data.chart_url = target.url;
  return data;
}

export function cdpSetupSteps() {
  const { port } = cdpConfig();
  return [
    "Close all Chrome windows (only the debug profile should use port 9222).",
    `Start Chrome with remote debugging, e.g. run xau-story/tv-bridge/start-chrome-debug.ps1 (port ${port}).`,
    "Log into TradingView in that Chrome window and open your XAU chart on 3m.",
    "Load 7H-Fractal, TSI-RSI Direction, Range Oscillator v4, and SMC Target v2 with dashboards visible.",
    "Keep the chart tab open, then click Pull from chart in Miracle.",
  ];
}

function matchStackStudies(studies, stack) {
  if (!stack?.studies?.length || !Array.isArray(studies)) return [];
  const names = studies.map((s) => s.name || "");
  const found = [];
  for (const spec of stack.studies) {
    const hit = names.find((name) =>
      (spec.match || []).some((token) => name.toLowerCase().includes(token.toLowerCase())),
    );
    if (hit) found.push(hit);
  }
  return found;
}

export function formatMiracleSnapshot(raw, stack) {
  if (!raw?.connected) {
    return {
      ok: false,
      error: raw?.error || "Chart not connected",
      setup: raw?.setup || cdpSetupSteps(),
      debugTargets: raw?.debug_targets || raw?.debugTargets,
    };
  }

  const stackStudies = matchStackStudies(raw.studies, stack);
  const lines = [];
  lines.push(`Symbol: ${raw.symbol || "?"} @ ${raw.interval || "?"} (chart TF)`);
  if (raw.lastBar?.c != null) {
    lines.push(
      `Last loaded bar close: ${raw.lastBar.c} (O ${raw.lastBar.o} H ${raw.lastBar.h} L ${raw.lastBar.l})`,
    );
  }
  if (stackStudies.length) {
    lines.push(`Stack detected: ${stackStudies.join(" · ")}`);
  } else if (stack?.studies?.length) {
    lines.push(
      `Stack not fully detected on chart — expected: ${stack.studies.map((s) => s.match?.[0]).join(", ")}`,
    );
  }
  lines.push(formatDeskUpdatedLine(raw.webhookState));
  if (raw.replay) lines.push(`Replay: ${JSON.stringify(raw.replay)}`);

  if (raw.barSummary) {
    const s = raw.barSummary;
    lines.push(
      `Loaded window: ${s.bars} bars — high ${s.high}, low ${s.low}, range ${s.range}, last ${s.lastClose}, net ${s.netChange >= 0 ? "+" : ""}${s.netChange}`,
    );
  }

  const tableBlocks = [];
  for (const block of raw.studyTables || []) {
    if (!block.rows?.length) continue;
    tableBlocks.push(`[${block.name}]`);
    for (const row of block.rows) tableBlocks.push(`  ${row}`);
  }

  for (const block of raw.dataWindows || []) {
    const entries = Object.entries(block.values || {});
    if (!entries.length) continue;
    tableBlocks.push(`[${block.name} — plots]`);
    for (const [key, value] of entries) tableBlocks.push(`  ${key}: ${value}`);
  }

  for (const block of raw.studyLevels || []) {
    if (!block.levels?.length) continue;
    tableBlocks.push(`[${block.name} — price lines]`);
    tableBlocks.push(`  ${block.levels.join(", ")}`);
  }

  for (const block of raw.studyLabels || []) {
    if (!block.labels?.length) continue;
    tableBlocks.push(`[${block.name} — labels]`);
    for (const label of block.labels.slice(0, 24)) {
      const bit =
        label.text && label.price != null
          ? `${label.text} @ ${label.price}`
          : label.text || String(label.price);
      tableBlocks.push(`  ${bit}`);
    }
  }

  if (raw.recentBars?.length) {
    const tail = raw.recentBars.slice(-12);
    tableBlocks.push("[Last 12 bars O/H/L/C — CDP loaded window]");
    for (const b of tail) {
      tableBlocks.push(`  ${b.o} / ${b.h} / ${b.l} / ${b.c}`);
    }
  }

  const desk = raw.deskLines || raw.statusRows || [];
  if (desk.length) {
    tableBlocks.push("[Page text]");
    for (const row of desk.slice(0, 16)) tableBlocks.push(`  ${row}`);
  }

  const webhookLines = [];
  const hasWebhook = appendWebhookDesk(webhookLines, raw.webhookState);

  const hasPrice = Boolean(raw.barSummary);
  if (!tableBlocks.length && !hasPrice && !hasWebhook) {
    return {
      ok: false,
      error:
        "Connected to the chart but Pine dashboards are empty. Keep 7H narrator, TSI-RSI direction dashboard, Range clock, and SMC tables enabled, then pull again.",
      setup: [
        "On each script: turn ON narrator/dashboard/clock (7H table, TSI-RSI direction table, Range clock, SMC bias/turn).",
        "Click the chart pane once so TradingView loads study graphics.",
        "Pull from chart again.",
      ],
    };
  }

  if (hasWebhook) lines.push(...webhookLines);

  if (tableBlocks.length || hasPrice) {
    lines.push("", "Desk pack (CDP text export — not a screenshot):");
    lines.push(...tableBlocks);
  }
  if (!hasWebhook) {
    lines.push(
      "",
      "Note: Turn on Miracle webhook on each script and run tv-bridge for full narrator rows; CDP export may omit table cells.",
    );
  } else {
    lines.push("", "Note: Prefer Live webhook desk rows over CDP when both are present.");
  }
  lines.push("", `Pulled at: ${new Date().toISOString()}`);

  return {
    ok: true,
    snapshot: lines.join("\n"),
    meta: {
      symbol: raw.symbol,
      interval: raw.interval,
      chartUrl: raw.chart_url,
      stackStudies,
      studyCount: raw.studies?.length ?? 0,
      tablesRead: (raw.studyTables || []).filter((t) => t.rows?.length).map((t) => t.name),
      webhookDeskLayers: raw.webhookState?.layers,
      webhookAgeSeconds: raw.webhookState?.age_seconds,
    },
  };
}

export async function probeTradingViewCdp(timeoutMs = 1200) {
  try {
    const { host, port } = cdpConfig();
    const response = await fetch(`http://${host}:${port}/json/list`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return false;
    const targets = await response.json();
    return Boolean(pickChartTarget(targets));
  } catch {
    return false;
  }
}

export async function pullTradingViewSnapshot(personaId = "miracle") {
  const stack = loadTvStack(personaId);
  const webhookState = await fetchTvBridgeState();
  let raw;
  try {
    raw = await pullViaNodeCdp();
  } catch (error) {
    if (webhookState?.desk) {
      raw = enrichRawFromWebhook({
        connected: true,
        symbol: webhookState.sym,
        interval: webhookState.interval,
        webhookState,
      });
      return formatMiracleSnapshot(raw, stack);
    }
    return formatMiracleSnapshot(
      {
        connected: false,
        error: error.message || "CDP pull failed",
        setup: cdpSetupSteps(),
        webhookState,
      },
      stack,
    );
  }
  raw.webhookState = webhookState;
  const whBar = webhookOhlcFromState(webhookState);
  if (whBar?.o != null && (raw.lastBar?.c == null || raw.lastBar?.o == null)) {
    raw.lastBar = whBar;
  }
  return formatMiracleSnapshot(raw, stack);
}

/** Best-effort refresh for /api/turn — never throws; keeps prior text when pull is thin. */
export async function resolveTurnSnapshot(personaId, priorContext, { autoPull = true, contextDirty = false } = {}) {
  const prior = String(priorContext || "");
  if (!autoPull || contextDirty) {
    return {
      context: prior,
      refreshed: false,
      skippedBecauseDirty: contextDirty,
    };
  }
  const pulled = await pullTradingViewSnapshot(personaId);
  if (pulled.ok && pulled.snapshot) {
    return {
      context: pulled.snapshot,
      refreshed: true,
      meta: pulled.meta,
    };
  }
  if (prior.trim()) {
    return {
      context: prior,
      refreshed: false,
      warning: pulled.error || "Chart pull did not return new data; using the previous snapshot.",
    };
  }
  return {
    context: prior,
    refreshed: false,
    warning: pulled.error || "No chart or webhook data yet.",
  };
}