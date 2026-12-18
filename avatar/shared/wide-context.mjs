import { loadEnv } from "./env.mjs";
import { probeTradingViewCdp } from "./tv-chart.mjs";

const UA = "MiracleDesk/1.0 (context-fetch)";

export function wideContextEnabled() {
  loadEnv();
  const raw = process.env.MIRACLE_WIDE_CONTEXT;
  if (raw == null || raw === "") return true;
  return raw !== "0" && raw.toLowerCase() !== "false";
}

async function fetchText(url, timeoutMs = 8000) {
  const response = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "*/*" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

/** @param {string} symbol Yahoo chart symbol e.g. GC=F, DX-Y.NYB */
async function yahooQuote(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;
  const payload = await fetchText(url, 10_000).then((t) => JSON.parse(t));
  const meta = payload?.chart?.result?.[0]?.meta;
  if (!meta?.regularMarketPrice) return null;
  return {
    symbol,
    price: meta.regularMarketPrice,
    changePct: meta.regularMarketChangePercent,
    dayHigh: meta.regularMarketDayHigh,
    dayLow: meta.regularMarketDayLow,
    currency: meta.currency || "USD",
  };
}

async function googleNewsHeadlines(query, limit = 5) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const xml = await fetchText(url, 10_000);
  const titles = [];
  const re = /<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>/g;
  let match;
  while ((match = re.exec(xml)) && titles.length < limit + 2) {
    const title = match[1]?.trim();
    if (!title || title === "Google News" || title.startsWith("Search")) continue;
    titles.push(title);
  }
  return titles.slice(0, limit);
}

function fmtPct(n) {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n >= 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

/**
 * Best-effort macro + headline block appended to the market snapshot on each turn.
 * Desk webhook rows remain authoritative for levels; this is cross-check / narrative fuel.
 */
export async function buildWideContextBlock(userText = "") {
  if (!wideContextEnabled()) return "";

  const lines = [];
  lines.push("", "--- Wider context (auto-fetched each turn; not your TradingView pixel chart) ---");

  const marketLines = [];
  const quotes = await Promise.allSettled([
    yahooQuote("GC=F"),
    yahooQuote("DX-Y.NYB"),
    yahooQuote("EURUSD=X"),
  ]);
  for (const result of quotes) {
    if (result.status !== "fulfilled" || !result.value) continue;
    const q = result.value;
    const label =
      q.symbol === "GC=F"
        ? "Gold futures (GC=F)"
        : q.symbol === "DX-Y.NYB"
          ? "US dollar index (DXY)"
          : q.symbol;
    marketLines.push(
      `${label}: ${q.price} (${fmtPct(q.changePct)} today) · day H ${q.dayHigh ?? "—"} L ${q.dayLow ?? "—"}`,
    );
  }
  if (marketLines.length) {
    lines.push("[Live markets — Yahoo Finance]");
    for (const row of marketLines) lines.push(`  ${row}`);
  } else {
    lines.push("[Live markets] unavailable this turn (network or rate limit).");
  }

  const query =
    /\bxau|gold|xag|silver\b/i.test(userText) || !userText.trim()
      ? "XAUUSD gold price"
      : `${userText.trim().slice(0, 80)} gold`;
  try {
    const headlines = await googleNewsHeadlines(query, 4);
    if (headlines.length) {
      lines.push("[Headlines — Google News RSS, last few]");
      for (const h of headlines) lines.push(`  · ${h}`);
    }
  } catch {
    lines.push("[Headlines] unavailable this turn.");
  }

  const cdp = await probeTradingViewCdp(1500);
  lines.push(
    `[Your TradingView chart] Chrome debug ${cdp ? "connected — snapshot above includes CDP + webhook when pull runs" : "not connected — desk webhook only unless you open debug Chrome"}.`,
  );
  lines.push(
    "On air: separate **desk levels** (webhook/Pine) from **macro tape** (Yahoo/headlines). You may connect them qualitatively; do not quote desk prices from Yahoo.",
  );

  return lines.join("\n");
}