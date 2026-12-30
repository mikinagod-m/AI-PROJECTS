import { NextResponse } from "next/server";
import { registerOwner } from "@/lib/auth";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    email?: string;
    password?: string;
    orgName?: string;
  };
  if (!body.email || !body.password || !body.orgName) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const result = await registerOwner({
    email: body.email,
    password: body.password,
    orgName: body.orgName,
  });
  return NextResponse.json(result);
}
