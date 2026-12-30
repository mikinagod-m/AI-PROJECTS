import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import type { ObjectLabel } from "@/lib/types";
import { createWatchRule } from "@/lib/watch";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json()) as {
    siteId?: string;
    cameraIds?: string[];
    labels?: ObjectLabel[];
    afterLocalTime?: string;
    timezone?: string;
  };
  if (
    !body.siteId ||
    !body.cameraIds ||
    !body.labels ||
    !body.afterLocalTime ||
    !body.timezone
  ) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const site = await prisma.site.findFirst({
    where: { id: body.siteId, orgId: session.orgId },
  });
  if (!site) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const result = await createWatchRule(body.siteId, {
    cameraIds: body.cameraIds,
    labels: body.labels,
    afterLocalTime: body.afterLocalTime,
    timezone: body.timezone,
  });
  return NextResponse.json(result);
}
