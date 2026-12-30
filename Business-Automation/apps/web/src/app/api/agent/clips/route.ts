import { NextResponse } from "next/server";
import { recordHeartbeat } from "@/lib/agent-auth";
import { saveClip, assertClipAllowed } from "@/lib/clips";
import { prisma } from "@/lib/db";

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!authorization.startsWith(prefix)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const auth = await recordHeartbeat(authorization.slice(prefix.length));
  if ("error" in auth) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const form = await request.formData();
  const eventId = String(form.get("eventId") ?? "");
  const durationS = Number(form.get("durationS"));
  const file = form.get("file");
  if (!eventId || !Number.isFinite(durationS) || !(file instanceof Blob)) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const allowed = assertClipAllowed({
    durationS,
    bytes: file.size,
  });
  if (!allowed.ok) {
    return NextResponse.json(allowed, { status: 400 });
  }
  const event = await prisma.event.findFirst({
    where: { id: eventId, siteId: auth.siteId },
  });
  if (!event) {
    return NextResponse.json({ error: "unknown_event" }, { status: 400 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const result = await saveClip({ eventId, durationS, bytes });
  if ("error" in result) {
    return NextResponse.json(result, { status: 400 });
  }
  return NextResponse.json(result);
}
