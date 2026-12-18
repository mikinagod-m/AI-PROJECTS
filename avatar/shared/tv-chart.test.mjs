import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMiracleSnapshot } from "./tv-chart.mjs";

test("formatMiracleSnapshot prefers webhook desk rows", () => {
  const stack = { studies: [{ match: ["7H"] }, { match: ["TSM"] }, { match: ["Range"] }] };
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
      t: barMs,
      layers: { h7: barMs, tsm: barMs, range: barMs },
      bridge_received_at: receivedIso,
      age_seconds: 30,
      desk: {
        h7: { bias: "Bullish", action: "Now: lean long" },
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
});