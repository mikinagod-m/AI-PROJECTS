import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { sessionOptions, type SessionData } from "@/lib/auth";
import { addCamera, cameraPublicStatus } from "@/lib/cameras";
import { prisma } from "@/lib/db";
import { isSiteOnline } from "@/lib/site-status";

async function requireSession() {
  const session = await getIronSession<SessionData>(
    await cookies(),
    sessionOptions,
  );
  if (!session.userId || !session.orgId) {
    return null;
  }
  return session;
}

export async function GET(request: Request) {
  const session = await requireSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const siteId = new URL(request.url).searchParams.get("siteId");
  if (!siteId) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const site = await prisma.site.findFirst({
    where: { id: siteId, orgId: session.orgId },
    include: { cameras: true, devices: true },
  });
  if (!site) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const heartbeat = site.devices[0]?.lastHeartbeatAt ?? null;
  const siteOnline = isSiteOnline(heartbeat);
  return NextResponse.json({
    cameras: site.cameras.map((c) => ({
      cameraId: c.id,
      frigateName: c.frigateName,
      displayName: c.displayName,
      status: cameraPublicStatus(c, siteOnline),
    })),
  });
}

export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json()) as {
    siteId?: string;
    displayName?: string;
    rtspUrl?: string;
  };
  if (!body.siteId || !body.displayName || !body.rtspUrl) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const site = await prisma.site.findFirst({
    where: { id: body.siteId, orgId: session.orgId },
  });
  if (!site) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const result = await addCamera(body.siteId, {
    displayName: body.displayName,
    rtspUrl: body.rtspUrl,
  });
  return NextResponse.json(result);
}
