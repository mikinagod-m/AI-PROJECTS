import { describe, it, expect, afterEach } from "vitest";
import { registerOwner } from "../src/lib/auth";
import { addCamera } from "../src/lib/cameras";
import { createSite } from "../src/lib/sites";
import { ingestEvent } from "../src/lib/events";
import { answerChat } from "../src/lib/chat";
import { saveClip } from "../src/lib/clips";
import { setAnalyseClip } from "../src/lib/vision";

const ANALYSE_FAILED = "Couldn't analyse that clip. Try again.";

afterEach(() => {
  setAnalyseClip(null);
});

async function siteWithPersonEvent() {
  const { orgId } = await registerOwner({
    email: `vision-${Date.now()}@test`,
    password: "correct-horse",
    orgName: "Org",
  });
  const { siteId, deviceToken } = await createSite(orgId, {
    name: "S",
    timezone: "UTC",
  });
  const { recordHeartbeat } = await import("../src/lib/agent-auth");
  await recordHeartbeat(deviceToken);
  const { cameraId } = await addCamera(siteId, {
    displayName: "Reception",
    rtspUrl: "rtsp://cam/stream",
  });
  const startAt = new Date("2026-12-30T12:00:00Z");
  const endAt = new Date("2026-12-30T12:00:05Z");
  const ingested = await ingestEvent(siteId, {
    frigateName: "reception",
    label: "person",
    startAt,
    endAt,
    frigateEventId: "frigate-vision-1",
  });
  if ("error" in ingested) {
    throw new Error("expected eventId");
  }
  const saved = await saveClip({
    eventId: ingested.eventId,
    durationS: 5,
    bytes: Buffer.from("fake-mp4"),
    now: startAt,
  });
  if ("error" in saved) {
    throw new Error("expected clipId");
  }
  return {
    siteId,
    cameraId,
    eventId: ingested.eventId,
    clipId: saved.clipId,
    startAt,
  };
}

describe("answerChat vision", () => {
  it("returns analyse_failed copy when analyseClip errors", async () => {
    const { siteId } = await siteWithPersonEvent();
    setAnalyseClip(async () => ({ error: "analyse_failed" }));
    const reply = await answerChat(siteId, "who came in last?");
    expect(reply).toEqual({
      ok: false,
      code: "analyse_failed",
      text: ANALYSE_FAILED,
    });
  });

  it("returns success with cameraName, occurredAt, clipId", async () => {
    const { siteId, clipId, startAt } = await siteWithPersonEvent();
    setAnalyseClip(async () => ({ text: "A person entered reception." }));
    const reply = await answerChat(siteId, "who came in last?");
    expect(reply.ok).toBe(true);
    if (!reply.ok) {
      throw new Error("expected success");
    }
    expect(reply.text).toBe("A person entered reception.");
    expect(reply.cameraName).toBe("Reception");
    expect(reply.occurredAt).toEqual(startAt);
    expect(reply.clipId).toBe(clipId);
  });

  it("returns analyse_failed when no jpeg frames can be extracted", async () => {
    const { siteId } = await siteWithPersonEvent();
    const reply = await answerChat(siteId, "who came in last?");
    expect(reply).toEqual({
      ok: false,
      code: "analyse_failed",
      text: ANALYSE_FAILED,
    });
  });

  it("strips personal names to a person", async () => {
    const { siteId } = await siteWithPersonEvent();
    setAnalyseClip(async () => ({ text: "John entered reception." }));
    const reply = await answerChat(siteId, "who came in last?");
    expect(reply.ok).toBe(true);
    if (!reply.ok) {
      throw new Error("expected success");
    }
    expect(reply.text).toBe("A person entered reception.");
    expect(reply.text).not.toMatch(/John/);
  });
});
