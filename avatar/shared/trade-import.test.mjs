import assert from "node:assert/strict";
import test from "node:test";
import {
  brokerNaiveToUtcMs,
  parseBrokerCsv,
  BROKER_FIXED_UTC_OFFSET_MIN,
} from "./trade-import.mjs";

test("brokerNaiveToUtcMs uses fixed UTC+2 offset", () => {
  const ms = brokerNaiveToUtcMs("2026-12-16T09:22:17");
  assert.equal(BROKER_FIXED_UTC_OFFSET_MIN, 120);
  const utc = new Date(ms).toISOString();
  assert.match(utc, /2026-12-16T07:22:17/);
});

test("parseBrokerCsv dedupes identical open/close/direction/entry legs", () => {
  const csv = `Position ID,Symbol,Side,Volume,Open time,Open price,Close time,Close price,Profit,Commission,Swap,Net profit,Stop loss,Take profit,Exit reason,Opened via,EA,Platform
124392713,XAUUSD,Sell,0.01,2026-12-10T10:00:00,2650.1,2026-12-10T11:00:00,2648.0,-2,0,0,-2,0,0,,,,
124393840,XAUUSD,Sell,0.01,2026-12-10T10:00:00,2650.1,2026-12-10T11:00:00,2648.0,-2,0,0,-2,0,0,,,,
`;
  const { trades, dedupeWarnings } = parseBrokerCsv(csv);
  assert.equal(trades.length, 1);
  assert.equal(dedupeWarnings.length, 1);
});