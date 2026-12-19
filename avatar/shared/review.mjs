import fs from "node:fs";
import path from "node:path";
import { projectRoot } from "./env.mjs";
import { parseBrokerCsv } from "./trade-import.mjs";
import { fetchSignalLog } from "./signal-log.mjs";
import { joinTradesToSignalLog } from "./trade-signal-join.mjs";
import { computeTradeStats } from "./trade-stats.mjs";
import { computeSignalReliability } from "./signal-reliability.mjs";
import { buildMessages, toOpenAIMessages } from "./history.mjs";
import { completeViaCursorAgent, cursorTurnTimeoutMs } from "./cursor-agent-turn.mjs";

let reviewPromptCache = "";

function loadReviewPrompt() {
  const file = path.join(projectRoot, "miracle", "review-prompt.md");
  const text = fs.readFileSync(file, "utf8").trim();
  reviewPromptCache = text;
  return text;
}

export function getReviewPrompt() {
  if (reviewPromptCache) return reviewPromptCache;
  return loadReviewPrompt();
}

/**
 * @param {{ csvText: string, fromMs?: number, toMs?: number, narrate?: boolean, question?: string }} opts
 */
export async function runEdgeReview({ csvText, fromMs, toMs, narrate = true, question = "" }) {
  const { trades, dedupeWarnings } = parseBrokerCsv(csvText);
  if (!trades.length) {
    return { error: "No trades parsed from CSV.", dedupeWarnings, trades: [] };
  }

  const minOpen = Math.min(...trades.map((t) => t.openUtcMs));
  const maxClose = Math.max(...trades.map((t) => t.closeUtcMs));
  const logFrom = fromMs ?? minOpen - 6 * 60 * 60 * 1000;
  const logTo = toMs ?? maxClose + 60 * 60 * 1000;

  const logRows = await fetchSignalLog({ fromMs: logFrom, toMs: logTo });
  const joined = joinTradesToSignalLog(trades, logRows);
  const stats = computeTradeStats(joined);
  const reliability = computeSignalReliability(logRows);

  const report = {
    tradeCount: joined.length,
    dedupeWarnings,
    logRowCount: logRows.length,
    logRange: { fromMs: logFrom, toMs: logTo },
    trades: joined.map(stripTradeForClient),
    stats,
    reliability,
  };

  if (!narrate) return { ...report, narration: null };

  const userText =
    question.trim() ||
    "Summarize edge, direction split, S+/B+ signal fired stats, alignment, and feed reliability. Show counts.";
  const context = JSON.stringify(report, null, 2);
  const built = buildMessages({
    systemPrompt: getReviewPrompt(),
    context,
    history: [],
    userText,
    maxTurns: 1,
  });
  const text = await completeViaCursorAgent(toOpenAIMessages(built), {
    timeoutMs: cursorTurnTimeoutMs(),
  });
  return { ...report, narration: text };
}

function stripTradeForClient(t) {
  return {
    id: t.id,
    symbol: t.symbol,
    direction: t.direction,
    openTime: t.openTime,
    closeTime: t.closeTime,
    entryPrice: t.entryPrice,
    exitPrice: t.exitPrice,
    profit: t.profit,
    result: t.result,
    entrySnapshot: t.entrySnapshot,
    collapsedIds: t.collapsedIds,
  };
}