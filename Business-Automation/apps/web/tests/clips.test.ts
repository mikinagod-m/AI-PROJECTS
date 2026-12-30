import { describe, it, expect, afterEach } from "vitest";
import { registerOwner } from "../src/lib/auth";
import { addCamera } from "../src/lib/cameras";
import { ingestEvent } from "../src/lib/events";
import { createSite } from "../src/lib/sites";
import {
  assertClipAllowed,
  getOrgClipBytes,
  sampleFrames,
  saveClip,
  setFrameExtractor,
} from "../src/lib/clips";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00]);

afterEach(() => {
  setFrameExtractor(null);
});

describe("assertClipAllowed", () => {
  it("rejects clips longer than 20 seconds", () => {
    expect(assertClipAllowed({ durationS: 21, bytes: 100 })).toEqual({
      ok: false,
      error: "too_long",
    });
  });
  it("allows 20 seconds", () => {
    expect(assertClipAllowed({ durationS: 20, bytes: 100 })).toEqual({
      ok: true,
    });
  });

  it("rejects clips larger than 20MB", () => {
    expect(
      assertClipAllowed({ durationS: 5, bytes: 20 * 1024 * 1024 + 1 }),
    ).toEqual({
      ok: false,
      error: "too_large",
    });
  });
});

describe("sampleFrames", () => {
  it("does not treat an mp4 blob as a jpeg frame", async () => {
    setFrameExtractor(async () => [Buffer.from("fake-mp4")]);
    expect(await sampleFrames("missing.mp4")).toEqual([]);
  });

  it("returns at most 8 jpeg frames from the extractor", async () => {
    const frames = Array.from({ length: 10 }, () => JPEG);
    setFrameExtractor(async () => frames);
    const sampled = await sampleFrames("clip.mp4");
    expect(sampled).toHaveLength(8);
    expect(sampled.every((b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)).toBe(
      true,
    );
  });
});

async function siteWithSavedClip() {
  const { orgId } = await registerOwner({
    email: `clip-bytes-${Date.now()}@test`,
    password: "correct-horse",
    orgName: "Org",
  });
  const { siteId } = await createSite(orgId, { name: "S", timezone: "UTC" });
  await addCamera(siteId, {
    displayName: "Reception",
    rtspUrl: "rtsp://cam/stream",
  });
  const ingested = await ingestEvent(siteId, {
    frigateName: "reception",
    label: "person",
    startAt: new Date("2026-12-30T12:00:00Z"),
    endAt: new Date("2026-12-30T12:00:05Z"),
    frigateEventId: `frigate-clip-${Date.now()}`,
  });
  if ("error" in ingested) {
    throw new Error("expected eventId");
  }
  const bytes = Buffer.from("fake-mp4-bytes");
  const saved = await saveClip({
    eventId: ingested.eventId,
    durationS: 5,
    bytes,
    now: new Date("2026-12-30T12:00:00Z"),
  });
  if ("error" in saved) {
    throw new Error("expected clipId");
  }
  return { orgId, clipId: saved.clipId, bytes };
}

describe("getOrgClipBytes", () => {
  it("returns clip bytes for the owning org before expiry", async () => {
    const { orgId, clipId, bytes } = await siteWithSavedClip();
    expect(await getOrgClipBytes(orgId, clipId, new Date("2026-12-30T13:00:00Z"))).toEqual(
      bytes,
    );
  });

  it("returns null for another org", async () => {
    const { clipId } = await siteWithSavedClip();
    const other = await registerOwner({
      email: `clip-other-${Date.now()}@test`,
      password: "correct-horse",
      orgName: "Other",
    });
    expect(
      await getOrgClipBytes(other.orgId, clipId, new Date("2026-12-30T13:00:00Z")),
    ).toBeNull();
  });

  it("returns null when the clip has expired", async () => {
    const { orgId, clipId } = await siteWithSavedClip();
    expect(
      await getOrgClipBytes(orgId, clipId, new Date("2027-01-02T13:00:00Z")),
    ).toBeNull();
  });
});
