import { NextResponse } from "next/server";
import { listCamerasForAgent } from "@/lib/cameras";

export async function GET(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!authorization.startsWith(prefix)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await listCamerasForAgent(authorization.slice(prefix.length));
  if ("error" in result) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(result);
}
