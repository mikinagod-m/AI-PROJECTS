import { test } from "node:test";
import assert from "node:assert/strict";
import { headlineQueryForUser, wideContextEnabled } from "./wide-context.mjs";

test("wideContextEnabled defaults on unless MIRACLE_WIDE_CONTEXT=false", () => {
  const prev = process.env.MIRACLE_WIDE_CONTEXT;
  delete process.env.MIRACLE_WIDE_CONTEXT;
  assert.equal(wideContextEnabled(), true);
  process.env.MIRACLE_WIDE_CONTEXT = "false";
  assert.equal(wideContextEnabled(), false);
  if (prev === undefined) delete process.env.MIRACLE_WIDE_CONTEXT;
  else process.env.MIRACLE_WIDE_CONTEXT = prev;
});

test("headlineQueryForUser biases toward macro event queries", () => {
  assert.match(headlineQueryForUser("what before FOMC"), /Federal Reserve/i);
  assert.match(headlineQueryForUser("CPI print today"), /inflation/i);
  assert.match(headlineQueryForUser(""), /gold/i);
});