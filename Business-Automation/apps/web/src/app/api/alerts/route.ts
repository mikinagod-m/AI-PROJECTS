import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { listAlerts } from "@/lib/watch";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const alerts = await listAlerts(session.orgId);
  return NextResponse.json({ alerts });
}
