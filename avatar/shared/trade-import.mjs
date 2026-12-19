/** Broker MT5 CSV → normalized trades (manual upload; no live broker link). */

// Verified Dec 2026: broker timestamps are fixed UTC+2 wall time with no suffix.
// Re-check after UK DST changeovers (last Sunday of March / October).
export const BROKER_FIXED_UTC_OFFSET_MIN = 120;

export function brokerNaiveToUtcMs(naiveIso) {
  const trimmed = String(naiveIso || "").trim();
  if (!trimmed) return NaN;
  return Date.parse(`${trimmed}Z`) - BROKER_FIXED_UTC_OFFSET_MIN * 60_000;
}

export function utcMsToLondonIso(utcMs) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    })
      .formatToParts(new Date(utcMs))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

function parseRow(header, line) {
  const cols = line.split(",");
  return Object.fromEntries(header.map((h, i) => [h, (cols[i] ?? "").trim()]));
}

/**
 * @param {string} csvText
 * @returns {{ trades: object[], dedupeWarnings: string[] }}
 */
export function parseBrokerCsv(csvText) {
  const lines = String(csvText || "")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  if (lines.length < 2) {
    return { trades: [], dedupeWarnings: ["CSV has no data rows."] };
  }
  const header = lines[0].split(",").map((h) => h.trim());
  const raw = lines.slice(1).map((line) => {
    const row = parseRow(header, line);
    const netProfit = Number(row["Net profit"]);
    const openUtcMs = brokerNaiveToUtcMs(row["Open time"]);
    const closeUtcMs = brokerNaiveToUtcMs(row["Close time"]);
    return {
      id: row["Position ID"],
      symbol: row["Symbol"],
      direction: String(row["Side"] || "").toLowerCase(),
      openUtcMs,
      closeUtcMs,
      openTime: Number.isFinite(openUtcMs) ? utcMsToLondonIso(openUtcMs) : "",
      closeTime: Number.isFinite(closeUtcMs) ? utcMsToLondonIso(closeUtcMs) : "",
      entryPrice: Number(row["Open price"]),
      exitPrice: Number(row["Close price"]),
      stopLoss: Number(row["Stop loss"]),
      takeProfit: Number(row["Take profit"]),
      profit: netProfit,
      result: netProfit > 0 ? "win" : netProfit < 0 ? "loss" : "breakeven",
    };
  });

  const { trades, dedupeWarnings } = dedupeTrades(raw);
  return { trades, dedupeWarnings };
}

function dedupeKey(t) {
  return `${t.openUtcMs}|${t.closeUtcMs}|${t.direction}|${t.entryPrice}`;
}

export function dedupeTrades(trades) {
  const groups = new Map();
  for (const t of trades) {
    const key = dedupeKey(t);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const out = [];
  const dedupeWarnings = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      out.push(group[0]);
      continue;
    }
    const ids = group.map((g) => g.id).filter(Boolean);
    dedupeWarnings.push(
      `Collapsed duplicate legs (same open/close/direction/entry): position IDs ${ids.join(", ")}`,
    );
    const merged = { ...group[0] };
    merged.profit = group.reduce((s, g) => s + (Number(g.profit) || 0), 0);
    merged.result =
      merged.profit > 0 ? "win" : merged.profit < 0 ? "loss" : "breakeven";
    merged.collapsedIds = ids;
    out.push(merged);
  }
  out.sort((a, b) => a.openUtcMs - b.openUtcMs);
  return { trades: out, dedupeWarnings };
}