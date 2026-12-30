import { NextResponse } from "next/server";
import { getOrgClipBytes } from "@/lib/clips";
import { getSession } from "@/lib/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ clipId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { clipId } = await context.params;
  const bytes = await getOrgClipBytes(session.orgId, clipId);
  if (!bytes) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": "video/mp4",
      "Cache-Control": "private, no-store",
    },
  });
}
