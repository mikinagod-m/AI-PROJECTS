import { prisma } from "./db";
import { sendAlertEmail } from "./email";
import type { ObjectLabel } from "./types";

export type WatchRuleMatch = {
  cameraIds: string[];
  labels: ObjectLabel[];
  afterLocalTime: string;
};

export type WatchEvent = {
  label: string;
  cameraId: string;
  startAt: Date;
};

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function localHm(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

export function eventMatchesRule(
  event: WatchEvent,
  rule: WatchRuleMatch,
  siteTimezone: string,
): boolean {
  if (!rule.labels.includes(event.label as ObjectLabel)) {
    return false;
  }
  if (rule.cameraIds.length > 0 && !rule.cameraIds.includes(event.cameraId)) {
    return false;
  }
  return localHm(event.startAt, siteTimezone) >= rule.afterLocalTime;
}

export async function createWatchRule(
  siteId: string,
  input: {
    cameraIds: string[];
    labels: ObjectLabel[];
    afterLocalTime: string;
    timezone: string;
  },
): Promise<{ ruleId: string }> {
  const rule = await prisma.watchRule.create({
    data: {
      siteId,
      cameraIds: input.cameraIds,
      labels: input.labels,
      afterLocalTime: input.afterLocalTime,
      timezone: input.timezone,
    },
  });
  return { ruleId: rule.id };
}

function alertUrl(alertId: string): string {
  const base = process.env.LOOKOUT_APP_URL ?? "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/watch?alert=${alertId}`;
}

async function deliverEmail(
  deliveryId: string,
  to: string,
  body: string,
  url: string,
): Promise<void> {
  try {
    await sendAlertEmail({ to, body, url });
    await prisma.alertDelivery.update({
      where: { id: deliveryId },
      data: { status: "sent", lastError: null },
    });
  } catch (error) {
    const lastError = error instanceof Error ? error.message : String(error);
    await prisma.alertDelivery.update({
      where: { id: deliveryId },
      data: { status: "failed", lastError },
    });
  }
}

export async function evaluateWatchRules(event: {
  id: string;
  siteId: string;
  cameraId: string;
  label: string;
  startAt: Date;
}): Promise<{ id: string }[]> {
  const site = await prisma.site.findUnique({
    where: { id: event.siteId },
    include: { org: { include: { users: true } }, watchRules: true },
  });
  if (!site) {
    return [];
  }
  const alerts: { id: string }[] = [];
  const to = site.org.users[0]?.email ?? "";
  for (const rule of site.watchRules) {
    const matchRule: WatchRuleMatch = {
      cameraIds: asStringArray(rule.cameraIds),
      labels: asStringArray(rule.labels) as ObjectLabel[],
      afterLocalTime: rule.afterLocalTime,
    };
    if (!eventMatchesRule(event, matchRule, site.timezone)) {
      continue;
    }
    const body = `${event.label} after ${rule.afterLocalTime}`;
    const alert = await prisma.alert.create({
      data: {
        ruleId: rule.id,
        eventId: event.id,
        body,
        deliveries: {
          create: [
            { channel: "inbox", status: "sent" },
            { channel: "email", status: "pending" },
          ],
        },
      },
      include: { deliveries: true },
    });
    const emailDelivery = alert.deliveries.find((d) => d.channel === "email");
    if (emailDelivery) {
      await deliverEmail(emailDelivery.id, to, body, alertUrl(alert.id));
    }
    alerts.push({ id: alert.id });
  }
  return alerts;
}

export async function listAlerts(orgId: string) {
  return prisma.alert.findMany({
    where: { rule: { site: { orgId } } },
    orderBy: { createdAt: "desc" },
    select: { id: true, body: true, createdAt: true },
  });
}

export async function retryFailedEmails(orgId: string): Promise<void> {
  const failed = await prisma.alertDelivery.findMany({
    where: {
      channel: "email",
      status: "failed",
      alert: { rule: { site: { orgId } } },
    },
    include: {
      alert: {
        include: {
          rule: {
            include: { site: { include: { org: { include: { users: true } } } } },
          },
        },
      },
    },
  });
  for (const delivery of failed) {
    const to = delivery.alert.rule.site.org.users[0]?.email ?? "";
    await deliverEmail(
      delivery.id,
      to,
      delivery.alert.body,
      alertUrl(delivery.alert.id),
    );
  }
}
