import { describe, it, expect, afterEach } from "vitest";
import { registerOwner } from "../src/lib/auth";
import { addCamera } from "../src/lib/cameras";
import { createSite } from "../src/lib/sites";
import { ingestEvent } from "../src/lib/events";
import { prisma } from "../src/lib/db";
import { setSendAlertEmail } from "../src/lib/email";
import {
  createWatchRule,
  eventMatchesRule,
  retryFailedEmails,
} from "../src/lib/watch";

afterEach(() => {
  setSendAlertEmail(null);
});

describe("eventMatchesRule", () => {
  it("matches person after 20:00 in site timezone", () => {
    const match = eventMatchesRule(
      {
        label: "person",
        cameraId: "cam1",
        startAt: new Date("2026-12-30T19:30:00Z"),
      },
      {
        cameraIds: ["cam1"],
        labels: ["person"],
        afterLocalTime: "20:00",
      },
      "Africa/Lagos",
    );
    expect(match).toBe(true);
  });

  it("does not match before 20:00", () => {
    const match = eventMatchesRule(
      {
        label: "person",
        cameraId: "cam1",
        startAt: new Date("2026-12-30T18:00:00Z"),
      },
      {
        cameraIds: ["cam1"],
        labels: ["person"],
        afterLocalTime: "20:00",
      },
      "Africa/Lagos",
    );
    expect(match).toBe(false);
  });

  it("treats empty cameraIds as all cameras", () => {
    const match = eventMatchesRule(
      {
        label: "person",
        cameraId: "any-cam",
        startAt: new Date("2026-12-30T19:30:00Z"),
      },
      {
        cameraIds: [],
        labels: ["person"],
        afterLocalTime: "20:00",
      },
      "Africa/Lagos",
    );
    expect(match).toBe(true);
  });
});

describe("evaluateWatchRules", () => {
  it("keeps inbox sent when sendAlertEmail throws", async () => {
    setSendAlertEmail(async () => {
      throw new Error("resend down");
    });
    const { orgId } = await registerOwner({
      email: "watch@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId } = await createSite(orgId, {
      name: "S",
      timezone: "Africa/Lagos",
    });
    const { cameraId } = await addCamera(siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/stream",
    });
    await createWatchRule(siteId, {
      cameraIds: [cameraId],
      labels: ["person"],
      afterLocalTime: "20:00",
      timezone: "Africa/Lagos",
    });
    const result = await ingestEvent(siteId, {
      frigateName: "reception",
      label: "person",
      startAt: new Date("2026-12-30T19:30:00Z"),
      endAt: new Date("2026-12-30T19:30:05Z"),
      frigateEventId: "watch-1",
    });
    expect("eventId" in result).toBe(true);
    if ("error" in result) {
      throw new Error("expected eventId");
    }
    const alert = await prisma.alert.findFirst({
      where: { eventId: result.eventId },
      include: { deliveries: true },
    });
    expect(alert).toBeTruthy();
    const inbox = alert?.deliveries.find((d) => d.channel === "inbox");
    const email = alert?.deliveries.find((d) => d.channel === "email");
    expect(inbox?.status).toBe("sent");
    expect(email?.status).toBe("failed");
    expect(email?.lastError).toBe("resend down");
  });

  it("does not drop inbox when retryFailedEmails still fails", async () => {
    setSendAlertEmail(async () => {
      throw new Error("still down");
    });
    const { orgId } = await registerOwner({
      email: "watch-retry@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId } = await createSite(orgId, {
      name: "S",
      timezone: "Africa/Lagos",
    });
    const { cameraId } = await addCamera(siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/stream",
    });
    await createWatchRule(siteId, {
      cameraIds: [cameraId],
      labels: ["person"],
      afterLocalTime: "20:00",
      timezone: "Africa/Lagos",
    });
    await ingestEvent(siteId, {
      frigateName: "reception",
      label: "person",
      startAt: new Date("2026-12-30T19:30:00Z"),
      endAt: new Date("2026-12-30T19:30:05Z"),
      frigateEventId: "watch-retry",
    });
    await retryFailedEmails(orgId);
    const inbox = await prisma.alertDelivery.findFirst({
      where: { channel: "inbox" },
    });
    const email = await prisma.alertDelivery.findFirst({
      where: { channel: "email" },
    });
    expect(inbox?.status).toBe("sent");
    expect(email?.status).toBe("failed");
  });

  it("retries failed emails only for the given org", async () => {
    setSendAlertEmail(async () => {
      throw new Error("down");
    });
    const a = await registerOwner({
      email: "org-a@test",
      password: "correct-horse",
      orgName: "Org A",
    });
    const b = await registerOwner({
      email: "org-b@test",
      password: "correct-horse",
      orgName: "Org B",
    });
    const siteA = await createSite(a.orgId, {
      name: "A",
      timezone: "Africa/Lagos",
    });
    const siteB = await createSite(b.orgId, {
      name: "B",
      timezone: "Africa/Lagos",
    });
    const camA = await addCamera(siteA.siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/a",
    });
    const camB = await addCamera(siteB.siteId, {
      displayName: "Reception",
      rtspUrl: "rtsp://cam/b",
    });
    await createWatchRule(siteA.siteId, {
      cameraIds: [camA.cameraId],
      labels: ["person"],
      afterLocalTime: "20:00",
      timezone: "Africa/Lagos",
    });
    await createWatchRule(siteB.siteId, {
      cameraIds: [camB.cameraId],
      labels: ["person"],
      afterLocalTime: "20:00",
      timezone: "Africa/Lagos",
    });
    await ingestEvent(siteA.siteId, {
      frigateName: "reception",
      label: "person",
      startAt: new Date("2026-12-30T19:30:00Z"),
      endAt: new Date("2026-12-30T19:30:05Z"),
      frigateEventId: "watch-a",
    });
    await ingestEvent(siteB.siteId, {
      frigateName: "reception",
      label: "person",
      startAt: new Date("2026-12-30T19:30:00Z"),
      endAt: new Date("2026-12-30T19:30:05Z"),
      frigateEventId: "watch-b",
    });
    setSendAlertEmail(async () => undefined);
    await retryFailedEmails(a.orgId);
    const siteAEvent = await prisma.event.findFirst({
      where: { siteId: siteA.siteId },
    });
    const siteBEvent = await prisma.event.findFirst({
      where: { siteId: siteB.siteId },
    });
    const emailA = await prisma.alertDelivery.findFirst({
      where: {
        channel: "email",
        alert: { eventId: siteAEvent?.id },
      },
    });
    const emailB = await prisma.alertDelivery.findFirst({
      where: {
        channel: "email",
        alert: { eventId: siteBEvent?.id },
      },
    });
    expect(emailA?.status).toBe("sent");
    expect(emailB?.status).toBe("failed");
  });
});
