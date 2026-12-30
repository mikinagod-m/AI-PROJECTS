import { NextResponse } from "next/server";
import { recordHeartbeat } from "@/lib/agent-auth";

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!authorization.startsWith(prefix)) {
    return new NextResponse(null, { status: 401 });
  }
  const result = await recordHeartbeat(authorization.slice(prefix.length));
  if ("error" in result) {
    return new NextResponse(null, { status: 401 });
  }
  return new NextResponse(null, { status: 204 });
}
