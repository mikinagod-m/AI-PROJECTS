import { NextResponse } from "next/server";
import { createSite, getOrgSite, siteInstallEnv } from "@/lib/sites";
import { getSession } from "@/lib/session";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const existing = await getOrgSite(session.orgId);
  if (existing) {
    return NextResponse.json({ error: "site exists" }, { status: 409 });
  }
  const body = (await request.json()) as { name?: string; timezone?: string };
  if (!body.name || !body.timezone) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const created = await createSite(session.orgId, {
    name: body.name,
    timezone: body.timezone,
  });
  const apiUrl = process.env.LOOKOUT_APP_URL ?? "https://app.example.com";
  return NextResponse.json({
    ...created,
    installEnv: siteInstallEnv(apiUrl, created.deviceToken),
  });
}
