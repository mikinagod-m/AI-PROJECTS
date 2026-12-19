import assert from "node:assert/strict";
import test from "node:test";
import { joinTradesToSignalLog, STALENESS_MS } from "./trade-signal-join.mjs";

test("join picks latest signal at or before open within staleness window", () => {
  const openUtcMs = 1_000_000;
  const trades = [
    {
      symbol: "XAUUSD",
      direction: "sell",
      openUtcMs,
      entrySnapshot: {},
    },
  ];
  const logRows = [
    { t: openUtcMs - STALENESS_MS - 1, sym: "OANDA:XAUUSD", layer: "h7", data: { bias: "old" } },
    { t: openUtcMs - 60_000, sym: "OANDA:XAUUSD", layer: "h7", data: { bias: "Bearish", dxyOk: true } },
    { t: openUtcMs + 60_000, sym: "OANDA:XAUUSD", layer: "h7", data: { bias: "future" } },
  ];
  const [joined] = joinTradesToSignalLog(trades, logRows);
  assert.equal(joined.entrySnapshot.h7.bias, "Bearish");
});