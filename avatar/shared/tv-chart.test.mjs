import { test } from "node:test";
import assert from "node:assert/strict";
import { deskQuoteFromState, deskTickerFromWebhookState, formatMiracleSnapshot } from "./tv-chart.mjs";

test("deskQuoteFromState reads webhook bar close", () => {
  const quote = deskQuoteFromState({
    sym: "OANDA:XAUUSD",
    interval: "3",
    c: 3650.1,
    bar: { o: 3648.2, h: 3651.5, l: 3647.0, c: 3650.1, t: Date.now() },
    bridge_received_at: new Date(Date.now() - 12_000).toISOString(),
    age_seconds: 12,
  });
  assert.equal(quote.symbol, "XAUUSD");
  assert.equal(quote.price, 3650.1);
  assert.equal(quote.o, 3648.2);
  assert.ok(quote.ageSeconds >= 11 && quote.ageSeconds <= 13);
});

test("formatMiracleSnapshot prefers webhook desk rows", () => {
  const stack = { studies: [{ match: ["7H"] }, { match: ["TSI-RSI"] }, { match: ["Range"] }] };
  const barMs = Date.now() - 30_000;
  const receivedIso = new Date(Date.now() - 30_000).toISOString();
  const raw = {
    connected: true,
    symbol: "OANDA:XAUUSD",
    interval: "3",
    webhookState: {
      sym: "OANDA:XAUUSD",
      interval: "3",
      c: 3650.1,
      bar: { o: 3648.2, h: 3651.5, l: 3647.0, c: 3650.1, t: barMs },
      recent_bars: [{ o: 3645.0, h: 3649.1, l: 3644.2, c: 3648.2, t: barMs - 180_000 }],
      t: barMs,
      layers: { h7: barMs, tsm: barMs, range: barMs },
      bridge_received_at: receivedIso,
      age_seconds: 30,
      desk: {
        h7: {
          bias: "Bullish",
          action: "Now: lean long",
          day: { open: 3655.0, high: 3662.0, low: 3628.0, range: 34.0, adrPct: "72.5" },
        },
        tsm: { decision: "GO LONG", rsi: "46.2" },
        range: { clock: "Inside-", osc: -70, pace: "Pace 40", edgeHold: 0 },
      },
    },
  };
  const result = formatMiracleSnapshot(raw, stack);
  assert.equal(result.ok, true);
  assert.match(result.snapshot, /Desk updated: \d{4}-\d{2}-\d{2} - \d{2}:\d{2}:\d{2} \(just now\)/);
  assert.match(result.snapshot, /Live webhook desk/);
  assert.match(result.snapshot, /BIAS: Bullish/);
  assert.match(result.snapshot, /Decision: GO LONG/);
  assert.match(result.snapshot, /Inside-/);
  assert.match(result.snapshot, /O 3648\.2 H 3651\.5 L 3647 C 3650\.1/);
  assert.match(result.snapshot, /Prior bars O\/H\/L\/C/);
  assert.match(result.snapshot, /Trading day/);
  assert.match(result.snapshot, /Open: 3655/);
});

test("deskTickerFromWebhookState uses bar close and short symbol", () => {
  const ticker = deskTickerFromWebhookState({
    sym: "OANDA:XAUUSD",
    stStr: "3",
    c: 3650.1,
    bar: { c: 3650.55, o: 3648, h: 3651, l: 3647, t: Date.now() },
    bridge_received_at: new Date().toISOString(),
  });
  assert.equal(ticker.symbol, "XAUUSD");
  assert.equal(ticker.timeframe, "3");
  assert.equal(ticker.price, 3650.55);
});