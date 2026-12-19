import { symbolsMatch } from "./signal-log.mjs";

export const LAYERS = ["h7", "tsm", "range", "smc"];
export const STALENESS_MS = 5 * 60 * 1000;

/**
 * @param {object[]} trades sorted by openUtcMs
 * @param {object[]} logRows from /signal-log (t, sym, layer, data)
 */
export function joinTradesToSignalLog(trades, logRows) {
  const byLayer = { h7: [], tsm: [], range: [], smc: [] };
  for (const row of logRows) {
    const layer = row.layer;
    if (byLayer[layer]) byLayer[layer].push(row);
  }
  for (const layer of LAYERS) {
    byLayer[layer].sort((a, b) => a.t - b.t);
  }

  return trades.map((trade) => {
    const entrySnapshot = {};
    for (const layer of LAYERS) {
      entrySnapshot[layer] = pickLayerSnapshot(trade, byLayer[layer]);
    }
    return { ...trade, entrySnapshot };
  });
}

function pickLayerSnapshot(trade, rows) {
  const openMs = trade.openUtcMs;
  let best = null;
  for (const row of rows) {
    if (!symbolsMatch(row.sym, trade.symbol)) continue;
    if (row.t > openMs) break;
    if (openMs - row.t <= STALENESS_MS) best = row.data;
  }
  return best ?? null;
}