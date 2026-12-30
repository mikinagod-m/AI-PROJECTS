import { NextResponse } from "next/server";
import { answerChat } from "@/lib/chat";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json()) as { siteId?: string; text?: string };
  if (!body.siteId || !body.text) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const site = await prisma.site.findFirst({
    where: { id: body.siteId, orgId: session.orgId },
  });
  if (!site) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const reply = await answerChat(body.siteId, body.text);
  return NextResponse.json(reply);
}
