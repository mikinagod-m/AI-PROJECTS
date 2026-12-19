#!/usr/bin/env node
/**
 * Smoke test: seed local tv-bridge signal-log (optional) + run Edge Review stats (no LLM).
 *
 * Usage:
 *   corepack pnpm review:demo              # local bridge, auto-start if down, seed + review
 *   corepack pnpm review:demo -- --remote  # use TV_BRIDGE_URL from .env (Railway)
 *   corepack pnpm review:demo -- --no-seed # skip webhook posts
 *   corepack pnpm review:demo -- --no-start-bridge
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { loadEnv, projectRoot } from "../shared/env.mjs";

const args = new Set(process.argv.slice(2).filter((a) => a !== "--"));
const useRemote = args.has("--remote");
const seed = !args.has("--no-seed");
const startBridge = !args.has("--no-start-bridge");
const keepBridge = args.has("--keep-bridge");
function demoPort() {
  return String(process.env.TV_BRIDGE_DEMO_PORT || process.env.PORT || "8787");
}

function localBaseUrl() {
  return `http://127.0.0.1:${demoPort()}`;
}

const DEMO_CSV = `Position ID,Symbol,Side,Volume,Open time,Open price,Close time,Close price,Profit,Commission,Swap,Net profit,Stop loss,Take profit,Exit reason,Opened via,EA,Platform
900001,XAUUSD,Sell,0.01,2026-12-16T09:22:17,2650.1,2026-12-16T10:22:17,2645.0,5.1,0,0,5.1,0,0,,,,
`;

function bridgeDir() {
  loadEnv();
  if (process.env.TV_BRIDGE_ROOT?.trim()) {
    return path.resolve(process.env.TV_BRIDGE_ROOT.trim());
  }
  const sibling = path.resolve(projectRoot, "..", "xau-story", "tv-bridge");
  return fs.existsSync(path.join(sibling, "bridge_app.py")) ? sibling : null;
}

function webhookUrl(base) {
  const secret = process.env.WEBHOOK_SECRET?.trim();
  const url = new URL("/webhook", `${base.replace(/\/$/, "")}/`);
  if (secret) url.searchParams.set("secret", secret);
  return url.toString();
}

async function bridgeHealthy(base) {
  try {
    const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForBridge(base, ms = 12_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await bridgeHealthy(base)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

let bridgePid = null;

function startLocalBridge() {
  const dir = bridgeDir();
  if (!dir) {
    console.error("Cannot find tv-bridge (set TV_BRIDGE_ROOT in .env).");
    process.exit(1);
  }
  loadEnv();
  if (!process.env.WEBHOOK_SECRET?.trim()) {
    console.warn("WEBHOOK_SECRET not set; local bridge may reject webhooks.");
  }
  const logFile = path.join(projectRoot, ".tmp", "tv-bridge-review-demo.log");
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const secret = process.env.WEBHOOK_SECRET?.trim() || "";
  const port = demoPort();
  const pid = execSync(
    `nohup env WEBHOOK_SECRET=${JSON.stringify(secret)} PORT=${port} HOST=127.0.0.1 python3 bridge_app.py >> ${JSON.stringify(logFile)} 2>&1 & echo $!`,
    { cwd: dir, encoding: "utf8" },
  ).trim();
  bridgePid = Number(pid) || null;
}

async function seedDemoWebhooks(base) {
  const target = webhookUrl(base);
  const OFF = 120;
  const openMs = Date.parse("2026-12-16T09:22:17Z") - OFF * 60_000;
  const SIG_T = openMs - 180_000;
  const posts = [
    { layer: "7h", h7: { dxyOk: true, trigger: "S+ SELL+ armed", bias: "Bearish" } },
    { layer: "tsm", tsm: { rsiOk: true, decision: "SHORT ONLY" } },
    { layer: "range", range: { oscOk: true, osc: 85 } },
    { layer: "smc", smc: { dxyCorrOk: true, decision: "LEAN SHORT" } },
  ];
  const basePayload = {
    kind: "miracle_desk",
    sym: "XAUUSD",
    interval: "3",
    c: 2650.5,
    t: SIG_T,
  };
  for (const p of posts) {
    const res = await fetch(target, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...basePayload, ...p }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`webhook ${p.layer} HTTP ${res.status}: ${text.slice(0, 120)}`);
    }
  }
}

async function probeSignalLog(base) {
  const url = new URL("/signal-log", `${base.replace(/\/$/, "")}/`);
  url.searchParams.set("from", "0");
  url.searchParams.set("to", String(9_999_999_999_999));
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`signal-log HTTP ${res.status} at ${base} — redeploy tv-bridge or use local bridge. ${text.slice(0, 80)}`);
  }
  const data = await res.json();
  return data.count ?? data.rows?.length ?? 0;
}

async function main() {
  loadEnv();

  let base;
  if (useRemote) {
    base = process.env.TV_BRIDGE_URL?.trim()?.replace(/\/$/, "");
    if (!base) {
      console.error("TV_BRIDGE_URL missing in .env");
      process.exit(1);
    }
  } else {
    const primary = "http://127.0.0.1:8787";
    if (await bridgeHealthy(primary)) {
      base = primary;
    } else if (startBridge) {
      process.env.TV_BRIDGE_DEMO_PORT = process.env.TV_BRIDGE_DEMO_PORT || "8791";
      base = localBaseUrl();
      console.log("Starting local tv-bridge on", base, "…");
      startLocalBridge();
      if (!(await waitForBridge(base))) {
        const logFile = path.join(projectRoot, ".tmp", "tv-bridge-review-demo.log");
        console.error("Local bridge did not become healthy on", base, "(see", logFile + ")");
        process.exit(1);
      }
    } else if (await bridgeHealthy(localBaseUrl())) {
      base = localBaseUrl();
    } else {
      console.error(
        "No local bridge on :8787. Start one or run without --no-start-bridge.",
      );
      process.exit(1);
    }
    process.env.TV_BRIDGE_URL = base;
  }

  const rowCountBefore = await probeSignalLog(base);
  if (seed) {
    await seedDemoWebhooks(base);
    console.log("Seeded 4-layer demo webhooks.");
  }

  const { runEdgeReview } = await import("../shared/review.mjs");
  const report = await runEdgeReview({ csvText: DEMO_CSV, narrate: false });
  if (report.error) {
    console.error(report.error);
    process.exit(1);
  }

  const t = report.trades[0];
  const summary = {
    bridge: base,
    signalLogRowsInRange: report.logRowCount,
    signalLogTotalHint: rowCountBefore,
    tradeCount: report.tradeCount,
    joinedH7: Boolean(t?.entrySnapshot?.h7),
    h7Trigger: t?.entrySnapshot?.h7?.trigger ?? null,
    sellWinRate: report.stats?.byDirection?.sell?.winRate,
    tsmAligned: report.stats?.byAlignment?.find((x) => x.layer === "tsm")?.aligned?.total,
  };

  console.log(JSON.stringify(summary, null, 2));
  if (!summary.joinedH7) {
    console.warn("7H not joined — ensure tv-bridge maps layer 7h → h7 (latest core.py) and webhooks use layer 7h.");
    process.exit(2);
  }
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  })
  .finally(() => {
    if (!keepBridge && bridgePid) {
      try {
        process.kill(bridgePid);
      } catch {
        /* ignore */
      }
    }
  });