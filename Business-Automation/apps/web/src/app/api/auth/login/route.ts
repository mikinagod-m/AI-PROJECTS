import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { sessionOptions, verifyLogin, type SessionData } from "@/lib/auth";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    email?: string;
    password?: string;
  };
  if (!body.email || !body.password) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const result = await verifyLogin(body.email, body.password);
  if (!result) {
    return NextResponse.json({ error: "invalid credentials" }, { status: 401 });
  }
  const session = await getIronSession<SessionData>(
    await cookies(),
    sessionOptions,
  );
  session.userId = result.userId;
  session.orgId = result.orgId;
  await session.save();
  return NextResponse.json(result);
}
