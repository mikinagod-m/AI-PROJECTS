import { prisma } from "./db";
import type { ObjectLabel } from "./types";
import { evaluateWatchRules } from "./watch";

const ALLOWED_LABELS = new Set<string>(["person", "vehicle", "animal"]);

const FRIGATE_LABEL_MAP: Record<string, ObjectLabel> = {
  person: "person",
  car: "vehicle",
  vehicle: "vehicle",
  dog: "animal",
  cat: "animal",
  animal: "animal",
};

const UNIX_SECONDS_CEILING = 1e12;

export type IngestEventInput = {
  frigateName: string;
  label: string;
  startAt: Date;
  endAt: Date;
  frigateEventId?: string;
};

export function mapFrigateLabel(label: string): ObjectLabel | null {
  return FRIGATE_LABEL_MAP[label] ?? null;
}

export function parseEventTimestamp(value: string | number): Date {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value < UNIX_SECONDS_CEILING ? value * 1000 : value);
  }
  const trimmed = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return parseEventTimestamp(Number(trimmed));
  }
  return new Date(value);
}

function isUniqueConflict(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === "P2002"
  );
}

export async function ingestEvent(
  siteId: string,
  input: IngestEventInput,
): Promise<{ eventId: string } | { error: "unknown_camera" | "bad_label" }> {
  if (!ALLOWED_LABELS.has(input.label)) {
    return { error: "bad_label" };
  }
  const camera = await prisma.camera.findFirst({
    where: { siteId, frigateName: input.frigateName },
  });
  if (!camera) {
    return { error: "unknown_camera" };
  }
  if (input.frigateEventId) {
    const existing = await prisma.event.findUnique({
      where: {
        siteId_frigateEventId: {
          siteId,
          frigateEventId: input.frigateEventId,
        },
      },
    });
    if (existing) {
      return { eventId: existing.id };
    }
  }
  try {
    const event = await prisma.event.create({
      data: {
        siteId,
        cameraId: camera.id,
        label: input.label as ObjectLabel,
        startAt: input.startAt,
        endAt: input.endAt,
        frigateEventId: input.frigateEventId,
      },
    });
    await evaluateWatchRules(event);
    return { eventId: event.id };
  } catch (error) {
    if (isUniqueConflict(error) && input.frigateEventId) {
      const existing = await prisma.event.findUnique({
        where: {
          siteId_frigateEventId: {
            siteId,
            frigateEventId: input.frigateEventId,
          },
        },
      });
      if (existing) {
        return { eventId: existing.id };
      }
    }
    throw error;
  }
}
