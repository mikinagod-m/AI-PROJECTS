import { prisma } from "./db";
import { parseChatIntent } from "./chat-intent";
import { isSiteOnline } from "./site-status";
import { sampleFrames } from "./clips";
import { analyseClip, isAnalyseClipInjected } from "./vision";
import type { ChatReply } from "./types";
export { chatReplyToView } from "./chat-view";

const NO_MATCH = "No matching event in that window";
const SITE_UNREACHABLE = "Site unreachable.";
const ANALYSE_FAILED = "Couldn't analyse that clip. Try again.";

function stripPersonalNames(text: string): string {
  return text.replace(
    /\b[A-Z][a-z]+(?=\s+(entered|walked|came|left|exited|stood|ran))\b/g,
    "A person",
  );
}

export async function answerChat(
  siteId: string,
  text: string,
  now: Date = new Date(),
): Promise<ChatReply> {
  const device = await prisma.siteDevice.findFirst({
    where: { siteId },
  });
  if (!isSiteOnline(device?.lastHeartbeatAt ?? null, now)) {
    return { ok: false, code: "site_unreachable", text: SITE_UNREACHABLE };
  }

  const cameras = await prisma.camera.findMany({
    where: { siteId },
    select: { displayName: true },
  });
  const camerasSearched = cameras.map((c) => c.displayName);

  const intent = parseChatIntent(text);
  if (intent.kind === "unsupported") {
    return { ok: false, code: "no_match", text: NO_MATCH, camerasSearched };
  }

  const event = await prisma.event.findFirst({
    where: { siteId, label: intent.label },
    orderBy: { startAt: "desc" },
    include: { camera: true },
  });
  if (!event) {
    return { ok: false, code: "no_match", text: NO_MATCH, camerasSearched };
  }

  const clip = await prisma.clip.findFirst({
    where: { eventId: event.id, expiresAt: { gt: now } },
    orderBy: { expiresAt: "desc" },
  });
  if (!clip) {
    return { ok: false, code: "no_match", text: NO_MATCH, camerasSearched };
  }

  const frames = await sampleFrames(clip.objectKey);
  if (frames.length === 0 && !isAnalyseClipInjected()) {
    return { ok: false, code: "analyse_failed", text: ANALYSE_FAILED };
  }
  const vision = await analyseClip(frames, {
    id: event.id,
    label: event.label,
    cameraName: event.camera.displayName,
    startAt: event.startAt.toISOString(),
    endAt: event.endAt.toISOString(),
  });
  if ("error" in vision) {
    return { ok: false, code: "analyse_failed", text: ANALYSE_FAILED };
  }

  return {
    ok: true,
    text: stripPersonalNames(vision.text),
    cameraName: event.camera.displayName,
    occurredAt: event.startAt,
    clipId: clip.id,
  };
}
