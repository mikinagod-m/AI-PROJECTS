import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getLatestSnapshot } from "@/lib/snapshots";
import { prisma } from "@/lib/db";

export async function GET(
  _request: Request,
  context: { params: Promise<{ cameraId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { cameraId } = await context.params;
  const camera = await prisma.camera.findFirst({
    where: { id: cameraId, site: { orgId: session.orgId } },
  });
  if (!camera) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const bytes = await getLatestSnapshot(camera.id);
  if (!bytes) {
    return new NextResponse(null, { status: 404 });
  }
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "no-store",
    },
  });
}
