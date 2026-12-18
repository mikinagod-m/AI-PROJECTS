import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTurnSnapshot } from "./tv-chart.mjs";

test("resolveTurnSnapshot skips pull when context is dirty", async () => {
  const result = await resolveTurnSnapshot("miracle", "my manual notes", {
    autoPull: true,
    contextDirty: true,
  });
  assert.equal(result.context, "my manual notes");
  assert.equal(result.refreshed, false);
  assert.equal(result.skippedBecauseDirty, true);
});

test("resolveTurnSnapshot skips pull when autoPull is off", async () => {
  const result = await resolveTurnSnapshot("miracle", "prior", { autoPull: false });
  assert.equal(result.context, "prior");
  assert.equal(result.refreshed, false);
});