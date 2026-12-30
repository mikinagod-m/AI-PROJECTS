import { describe, it, expect } from "vitest";
import {
  addCamera,
  cameraPublicStatus,
  listCamerasForAgent,
} from "../src/lib/cameras";
import { registerOwner } from "../src/lib/auth";
import { createSite } from "../src/lib/sites";
import { prisma } from "../src/lib/db";

describe("cameraPublicStatus", () => {
  it("forces offline when the site is unreachable", () => {
    expect(
      cameraPublicStatus({ status: "online" }, false),
    ).toBe("offline");
  });
  it("keeps a single camera offline when the site is up", () => {
    expect(
      cameraPublicStatus({ status: "offline" }, true),
    ).toBe("offline");
  });
  it("keeps a camera online when the site is up", () => {
    expect(
      cameraPublicStatus({ status: "online" }, true),
    ).toBe("online");
  });
});

describe("addCamera", () => {
  it("stores rtspUrl and returns a slug frigateName", async () => {
    const { orgId } = await registerOwner({
      email: "cam@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId } = await createSite(orgId, {
      name: "House",
      timezone: "UTC",
    });
    const result = await addCamera(siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/stream",
    });
    expect(result.frigateName).toBe("reception");
    expect(result.cameraId).toBeTruthy();
    const stored = await prisma.camera.findUnique({
      where: { id: result.cameraId },
    });
    expect(stored?.rtspUrl).toBe("rtsp://cam/stream");
    expect(stored?.displayName).toBe("Reception");
  });

  it("uniques duplicate display names per site", async () => {
    const { orgId } = await registerOwner({
      email: "cam2@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId } = await createSite(orgId, {
      name: "House",
      timezone: "UTC",
    });
    const first = await addCamera(siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/one",
    });
    const second = await addCamera(siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/two",
    });
    expect(first.frigateName).toBe("reception");
    expect(second.frigateName).toBe("reception-2");
  });
});

describe("listCamerasForAgent", () => {
  it("rejects a bad token", async () => {
    const result = await listCamerasForAgent("lookout_sit_nope");
    expect(result).toEqual({ error: "unauthorized" });
  });

  it("returns rtsp urls for a valid agent token", async () => {
    const { orgId } = await registerOwner({
      email: "agentcam@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId, deviceToken } = await createSite(orgId, {
      name: "House",
      timezone: "UTC",
    });
    await addCamera(siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/stream",
    });
    const result = await listCamerasForAgent(deviceToken);
    expect("cameras" in result).toBe(true);
    if ("error" in result) {
      throw new Error("expected cameras");
    }
    expect(result.cameras).toEqual([
      {
        frigateName: "reception",
        displayName: "Reception",
        rtspUrl: "rtsp://cam/stream",
      },
    ]);
  });
});
