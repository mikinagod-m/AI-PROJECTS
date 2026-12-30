import { NextResponse } from "next/server";
import { recordHeartbeat } from "@/lib/agent-auth";
import { putSnapshot } from "@/lib/snapshots";

export async function PUT(
  request: Request,
  context: { params: Promise<{ frigateName: string }> },
) {
  const authorization = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!authorization.startsWith(prefix)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const auth = await recordHeartbeat(authorization.slice(prefix.length));
  if ("error" in auth) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { frigateName } = await context.params;
  const bytes = Buffer.from(await request.arrayBuffer());
  const result = await putSnapshot(auth.siteId, frigateName, bytes);
  if (!result.ok) {
    return NextResponse.json(result, { status: 400 });
  }
  return new NextResponse(null, { status: 204 });
}
