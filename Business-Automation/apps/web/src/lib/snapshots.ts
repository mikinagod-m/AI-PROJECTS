import { prisma } from "./db";

export const MAX_SNAPSHOT_BYTES = 500 * 1024;

const latest = new Map<string, Buffer>();

export function clearSnapshots(): void {
  latest.clear();
}

export async function putSnapshot(
  siteId: string,
  frigateName: string,
  bytes: Buffer,
): Promise<{ ok: true } | { ok: false; error: "too_large" | "unknown_camera" }> {
  if (bytes.length > MAX_SNAPSHOT_BYTES) {
    return { ok: false, error: "too_large" };
  }
  const camera = await prisma.camera.findFirst({
    where: { siteId, frigateName },
  });
  if (!camera) {
    return { ok: false, error: "unknown_camera" };
  }
  latest.set(camera.id, Buffer.from(bytes));
  if (camera.status !== "online") {
    await prisma.camera.update({
      where: { id: camera.id },
      data: { status: "online" },
    });
  }
  return { ok: true };
}

export async function getLatestSnapshot(
  cameraId: string,
): Promise<Buffer | null> {
  return latest.get(cameraId) ?? null;
}
