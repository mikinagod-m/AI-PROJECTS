const LAYERS = ["h7", "tsm", "range", "smc"];

function rate(wins, total) {
  return {
    wins,
    losses: total - wins,
    total,
    winRate: total > 0 ? wins / total : null,
  };
}

export function winRateByDirection(trades) {
  const sell = trades.filter((t) => t.direction === "sell");
  const buy = trades.filter((t) => t.direction === "buy");
  return {
    sell: rate(sell.filter((t) => t.result === "win").length, sell.length),
    buy: rate(buy.filter((t) => t.result === "win").length, buy.length),
    all: rate(
      trades.filter((t) => t.result === "win").length,
      trades.length,
    ),
  };
}

export function layerPlusFlags(layer, data) {
  if (!data || typeof data !== "object") return { sellPlus: false, buyPlus: false, anyPlus: false };
  const blob = JSON.stringify(data);
  const sellPlus = /S\+|SELL\+/i.test(blob);
  const buyPlus = /B\+|BUY\+/i.test(blob);
  return { sellPlus, buyPlus, anyPlus: sellPlus || buyPlus };
}

export function winRateBySignalFired(trades, layer) {
  const fired = [];
  const notFired = [];
  for (const t of trades) {
    const snap = t.entrySnapshot?.[layer];
    const flags = layerPlusFlags(layer, snap);
    const relevant =
      layer === "h7"
        ? t.direction === "sell"
          ? flags.sellPlus
          : t.direction === "buy"
            ? flags.buyPlus
            : flags.anyPlus
        : flags.anyPlus;
    (relevant ? fired : notFired).push(t);
  }
  return {
    layer,
    signalFired: rate(fired.filter((t) => t.result === "win").length, fired.length),
    signalNotFired: rate(
      notFired.filter((t) => t.result === "win").length,
      notFired.length,
    ),
  };
}

function layerBiasAligned(layer, snap, direction) {
  if (!snap) return null;
  if (layer === "h7") {
    const bias = String(snap.bias || "").toLowerCase();
    if (bias.includes("bull")) return direction === "buy";
    if (bias.includes("bear")) return direction === "sell";
    return null;
  }
  if (layer === "tsm") {
    const d = String(snap.decision || "").toUpperCase();
    if (d.includes("SHORT") || d.includes("SELL")) return direction === "sell";
    if (d.includes("LONG") || d.includes("BUY") || d === "GO") {
      const m15 = String(snap.m15 || "").toLowerCase();
      if (m15.includes("bear")) return direction === "sell";
      if (m15.includes("bull")) return direction === "buy";
    }
    return null;
  }
  if (layer === "smc") {
    const bias = String(snap.bias || snap.trend || "").toLowerCase();
    if (bias.includes("bull")) return direction === "buy";
    if (bias.includes("bear")) return direction === "sell";
  }
  return null;
}

export function winRateByAlignment(trades, layer) {
  const aligned = [];
  const conflict = [];
  const unknown = [];
  for (const t of trades) {
    const snap = t.entrySnapshot?.[layer];
    const a = layerBiasAligned(layer, snap, t.direction);
    if (a === true) aligned.push(t);
    else if (a === false) conflict.push(t);
    else unknown.push(t);
  }
  return {
    layer,
    aligned: rate(aligned.filter((t) => t.result === "win").length, aligned.length),
    conflict: rate(conflict.filter((t) => t.result === "win").length, conflict.length),
    unknown: rate(unknown.filter((t) => t.result === "win").length, unknown.length),
  };
}

export function feedGapRate(trades, layer) {
  let gaps = 0;
  for (const t of trades) {
    if (t.entrySnapshot?.[layer] == null) gaps += 1;
  }
  return { layer, gaps, total: trades.length, gapRate: trades.length ? gaps / trades.length : null };
}

export function computeTradeStats(trades) {
  return {
    byDirection: winRateByDirection(trades),
    bySignalFired: LAYERS.map((l) => winRateBySignalFired(trades, l)),
    byAlignment: LAYERS.map((l) => winRateByAlignment(trades, l)),
    feedGaps: LAYERS.map((l) => feedGapRate(trades, l)),
  };
}