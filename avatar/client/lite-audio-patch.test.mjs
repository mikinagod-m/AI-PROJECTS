import assert from "node:assert/strict";
import test from "node:test";
import { encodeSpeakFrame } from "./lite-audio-patch.js";

test("encodes raw PCM speak frames and leaves base64 frames alone", () => {
  const raw = String.fromCharCode(0, 1, 2, 255, 16);
  const frame = JSON.stringify({ type: "agent.speak", event_id: "u1", audio: raw });
  const encoded = JSON.parse(encodeSpeakFrame(frame));
  assert.equal(encoded.audio, btoa(raw));

  const already = JSON.stringify({ type: "agent.speak", event_id: "u1", audio: btoa(raw) });
  assert.equal(encodeSpeakFrame(already), already);

  const other = JSON.stringify({ type: "agent.interrupt", event_id: "u1" });
  assert.equal(encodeSpeakFrame(other), other);
});
