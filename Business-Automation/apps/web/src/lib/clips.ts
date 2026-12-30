import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "./db";

const MAX_DURATION_S = 20;
const MAX_CLIP_BYTES = 20 * 1024 * 1024;
const TTL_MS = 48 * 60 * 60 * 1000;
const CLIPS_DIR = path.join(process.cwd(), ".clips");

export function assertClipAllowed(input: {
  durationS: number;
  bytes: number;
}): { ok: true } | { ok: false; error: "too_long" | "too_large" } {
  if (input.durationS > MAX_DURATION_S) {
    return { ok: false, error: "too_long" };
  }
  if (input.bytes > MAX_CLIP_BYTES) {
    return { ok: false, error: "too_large" };
  }
  return { ok: true };
}

export async function saveClip(input: {
  eventId: string;
  durationS: number;
  bytes: Buffer;
  now?: Date;
}): Promise<{ clipId: string } | { error: "too_long" | "too_large" }> {
  const allowed = assertClipAllowed({
    durationS: input.durationS,
    bytes: input.bytes.length,
  });
  if (!allowed.ok) {
    return { error: allowed.error };
  }
  const now = input.now ?? new Date();
  const clip = await prisma.clip.create({
    data: {
      eventId: input.eventId,
      objectKey: "pending",
      durationS: input.durationS,
      expiresAt: new Date(now.getTime() + TTL_MS),
    },
  });
  await mkdir(CLIPS_DIR, { recursive: true });
  const objectKey = `${clip.id}.mp4`;
  await writeFile(path.join(CLIPS_DIR, objectKey), input.bytes);
  await prisma.clip.update({
    where: { id: clip.id },
    data: { objectKey },
  });
  return { clipId: clip.id };
}

export type FrameExtractor = (clipPath: string) => Promise<Buffer[]>;

let frameExtractor: FrameExtractor | null = null;

export function setFrameExtractor(fn: FrameExtractor | null): void {
  frameExtractor = fn;
}

export function isJpeg(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

async function ffmpegExtract(clipPath: string): Promise<Buffer[]> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "lookout-frames-"));
  try {
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(
        "ffmpeg",
        [
          "-y",
          "-i",
          clipPath,
          "-vf",
          "fps=1",
          "-vframes",
          "8",
          path.join(dir, "frame-%02d.jpg"),
        ],
        { stdio: "ignore" },
      );
      proc.on("error", reject);
      proc.on("close", (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error("ffmpeg failed"));
        }
      });
    });
    const files = (await readdir(dir))
      .filter((f) => f.endsWith(".jpg"))
      .sort();
    const frames: Buffer[] = [];
    for (const file of files.slice(0, 8)) {
      frames.push(await readFile(path.join(dir, file)));
    }
    return frames;
  } catch {
    return [];
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function getOrgClipBytes(
  orgId: string,
  clipId: string,
  now: Date = new Date(),
): Promise<Buffer | null> {
  const clip = await prisma.clip.findFirst({
    where: {
      id: clipId,
      expiresAt: { gt: now },
      event: { site: { orgId } },
    },
  });
  if (!clip || clip.objectKey === "pending") {
    return null;
  }
  try {
    return await readFile(path.join(CLIPS_DIR, clip.objectKey));
  } catch {
    return null;
  }
}

export async function sampleFrames(objectKey: string): Promise<Buffer[]> {
  const clipPath = path.join(CLIPS_DIR, objectKey);
  const extract = frameExtractor ?? ffmpegExtract;
  const frames = await extract(clipPath);
  return frames.filter(isJpeg).slice(0, 8);
}
