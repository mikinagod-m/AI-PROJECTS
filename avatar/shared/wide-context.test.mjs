import { test } from "node:test";
import assert from "node:assert/strict";
import { wideContextEnabled } from "./wide-context.mjs";

test("wideContextEnabled defaults on unless MIRACLE_WIDE_CONTEXT=false", () => {
  const prev = process.env.MIRACLE_WIDE_CONTEXT;
  delete process.env.MIRACLE_WIDE_CONTEXT;
  assert.equal(wideContextEnabled(), true);
  process.env.MIRACLE_WIDE_CONTEXT = "false";
  assert.equal(wideContextEnabled(), false);
  if (prev === undefined) delete process.env.MIRACLE_WIDE_CONTEXT;
  else process.env.MIRACLE_WIDE_CONTEXT = prev;
});