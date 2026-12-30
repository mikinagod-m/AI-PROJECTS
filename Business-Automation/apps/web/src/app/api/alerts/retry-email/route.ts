import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { sessionOptions, type SessionData } from "@/lib/auth";
import { retryFailedEmails } from "@/lib/watch";

export async function POST() {
  const session = await getIronSession<SessionData>(
    await cookies(),
    sessionOptions,
  );
  if (!session.userId || !session.orgId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  await retryFailedEmails(session.orgId);
  return NextResponse.json({ ok: true });
}
