import { prisma } from "./db";
import { hashSiteToken } from "./tokens";
import type { CameraStatus } from "./types";

export function cameraPublicStatus(
  camera: { status: string },
  siteOnline: boolean,
): CameraStatus {
  if (!siteOnline) {
    return "offline";
  }
  return camera.status === "online" ? "online" : "offline";
}

function slugify(displayName: string): string {
  const slug = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "camera";
}

async function uniqueFrigateName(
  siteId: string,
  displayName: string,
): Promise<string> {
  const base = slugify(displayName);
  const existing = await prisma.camera.findMany({
    where: { siteId },
    select: { frigateName: true },
  });
  const used = new Set(existing.map((c) => c.frigateName));
  if (!used.has(base)) {
    return base;
  }
  let n = 2;
  while (used.has(`${base}-${n}`)) {
    n += 1;
  }
  return `${base}-${n}`;
}

export async function addCamera(
  siteId: string,
  input: { displayName: string; rtspUrl: string },
): Promise<{ cameraId: string; frigateName: string }> {
  const frigateName = await uniqueFrigateName(siteId, input.displayName);
  const camera = await prisma.camera.create({
    data: {
      siteId,
      frigateName,
      displayName: input.displayName,
      rtspUrl: input.rtspUrl,
      status: "offline",
    },
  });
  return { cameraId: camera.id, frigateName: camera.frigateName };
}

export async function listCamerasForAgent(
  token: string,
): Promise<
  | {
      cameras: {
        frigateName: string;
        displayName: string;
        rtspUrl: string;
      }[];
    }
  | { error: "unauthorized" }
> {
  const tokenHash = hashSiteToken(token);
  const device = await prisma.siteDevice.findFirst({ where: { tokenHash } });
  if (!device) {
    return { error: "unauthorized" };
  }
  const cameras = await prisma.camera.findMany({
    where: { siteId: device.siteId },
    orderBy: { frigateName: "asc" },
  });
  return {
    cameras: cameras.map((c) => ({
      frigateName: c.frigateName,
      displayName: c.displayName,
      rtspUrl: c.rtspUrl,
    })),
  };
}
