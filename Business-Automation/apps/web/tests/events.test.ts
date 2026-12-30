import { describe, it, expect, vi } from "vitest";
import { registerOwner } from "../src/lib/auth";
import { addCamera } from "../src/lib/cameras";
import { createSite } from "../src/lib/sites";
import {
  ingestEvent,
  mapFrigateLabel,
  parseEventTimestamp,
} from "../src/lib/events";
import { prisma } from "../src/lib/db";

describe("ingestEvent", () => {
  it("rejects labels outside person|vehicle|animal", async () => {
    const { orgId } = await registerOwner({
      email: "ev@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId } = await createSite(orgId, { name: "S", timezone: "UTC" });
    const result = await ingestEvent(siteId, {
      frigateName: "reception",
      label: "dog",
      startAt: new Date(),
      endAt: new Date(),
    });
    expect(result).toEqual({ error: "bad_label" });
  });

  it("rejects unknown cameras", async () => {
    const { orgId } = await registerOwner({
      email: "ev2@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId } = await createSite(orgId, { name: "S", timezone: "UTC" });
    const result = await ingestEvent(siteId, {
      frigateName: "reception",
      label: "person",
      startAt: new Date(),
      endAt: new Date(),
    });
    expect(result).toEqual({ error: "unknown_camera" });
  });

  it("inserts a person event for a known camera", async () => {
    const { orgId } = await registerOwner({
      email: "ev3@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId } = await createSite(orgId, { name: "S", timezone: "UTC" });
    await addCamera(siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/stream",
    });
    const startAt = new Date("2026-12-30T12:00:00Z");
    const endAt = new Date("2026-12-30T12:00:05Z");
    const result = await ingestEvent(siteId, {
      frigateName: "reception",
      label: "person",
      startAt,
      endAt,
      frigateEventId: "frigate-1",
    });
    expect("eventId" in result).toBe(true);
    if ("error" in result) {
      throw new Error("expected eventId");
    }
    const stored = await prisma.event.findUnique({ where: { id: result.eventId } });
    expect(stored?.label).toBe("person");
    expect(stored?.frigateEventId).toBe("frigate-1");
    expect(stored?.siteId).toBe(siteId);
  });

  it("deduplicates on siteId and frigateEventId", async () => {
    const { orgId } = await registerOwner({
      email: "ev4@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId } = await createSite(orgId, { name: "S", timezone: "UTC" });
    await addCamera(siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/stream",
    });
    const payload = {
      frigateName: "reception",
      label: "vehicle" as const,
      startAt: new Date(),
      endAt: new Date(),
      frigateEventId: "frigate-dup",
    };
    const first = await ingestEvent(siteId, payload);
    const second = await ingestEvent(siteId, payload);
    expect(first).toEqual(second);
    expect(await prisma.event.count({ where: { siteId } })).toBe(1);
  });

  it("returns the existing eventId when a unique race hits P2002", async () => {
    const { orgId } = await registerOwner({
      email: "ev5@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId } = await createSite(orgId, { name: "S", timezone: "UTC" });
    await addCamera(siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/stream",
    });
    const payload = {
      frigateName: "reception",
      label: "person" as const,
      startAt: new Date(),
      endAt: new Date(),
      frigateEventId: "frigate-race",
    };
    const first = await ingestEvent(siteId, payload);
    const realFind = prisma.event.findUnique.bind(prisma.event);
    const spy = vi.spyOn(prisma.event, "findUnique").mockImplementation(
      async (args) => {
        spy.mockImplementation(realFind);
        return null;
      },
    );
    const second = await ingestEvent(siteId, payload);
    spy.mockRestore();
    expect(second).toEqual(first);
    expect(await prisma.event.count({ where: { siteId } })).toBe(1);
  });
});

describe("parseEventTimestamp", () => {
  it("treats unix seconds as seconds not milliseconds", () => {
    const seconds = 1735560000;
    const date = parseEventTimestamp(seconds);
    expect(date.getTime()).toBe(seconds * 1000);
    expect(date.getUTCFullYear()).toBe(2024);
  });
});

describe("mapFrigateLabel", () => {
  it("maps Frigate labels onto person|vehicle|animal", () => {
    expect(mapFrigateLabel("person")).toBe("person");
    expect(mapFrigateLabel("car")).toBe("vehicle");
    expect(mapFrigateLabel("dog")).toBe("animal");
    expect(mapFrigateLabel("cat")).toBe("animal");
    expect(mapFrigateLabel("bird")).toBeNull();
  });
});
