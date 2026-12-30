import { afterEach, describe, expect, it } from "vitest";
import { addCamera, cameraPublicStatus } from "../src/lib/cameras";
import { registerOwner } from "../src/lib/auth";
import { createSite } from "../src/lib/sites";
import { prisma } from "../src/lib/db";
import {
  clearSnapshots,
  getLatestSnapshot,
  putSnapshot,
} from "../src/lib/snapshots";

afterEach(() => {
  clearSnapshots();
});

async function setupCamera() {
  const { orgId } = await registerOwner({
    email: "snap@test",
    password: "correct-horse",
    orgName: "Org",
  });
  const { siteId } = await createSite(orgId, {
    name: "House",
    timezone: "UTC",
  });
  const camera = await addCamera(siteId, {
    displayName: "Reception",
    rtspUrl: "rtsp://cam/stream",
  });
  return { siteId, ...camera };
}

describe("putSnapshot", () => {
  it("rejects snapshots larger than 500KB", async () => {
    const { siteId, frigateName } = await setupCamera();
    const bytes = Buffer.alloc(500 * 1024 + 1);
    expect(await putSnapshot(siteId, frigateName, bytes)).toEqual({
      ok: false,
      error: "too_large",
    });
  });

  it("returns the latest snapshot for a camera tile", async () => {
    const { siteId, cameraId, frigateName } = await setupCamera();
    const first = Buffer.from([0xff, 0xd8, 0xff, 0x01]);
    const second = Buffer.from([0xff, 0xd8, 0xff, 0x02]);
    expect(await putSnapshot(siteId, frigateName, first)).toEqual({ ok: true });
    expect(await putSnapshot(siteId, frigateName, second)).toEqual({ ok: true });
    expect(await getLatestSnapshot(cameraId)).toEqual(second);
  });

  it("marks the camera online so Live can show the snapshot", async () => {
    const { siteId, cameraId, frigateName } = await setupCamera();
    const before = await prisma.camera.findUnique({ where: { id: cameraId } });
    expect(before?.status).toBe("offline");
    expect(await putSnapshot(siteId, frigateName, Buffer.from([0xff, 0xd8, 0xff, 0x01]))).toEqual(
      { ok: true },
    );
    const after = await prisma.camera.findUnique({ where: { id: cameraId } });
    expect(after?.status).toBe("online");
    expect(cameraPublicStatus(after!, true)).toBe("online");
  });
});
