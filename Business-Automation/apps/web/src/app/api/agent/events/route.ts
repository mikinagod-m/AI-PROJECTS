import { NextResponse } from "next/server";
import { recordHeartbeat } from "@/lib/agent-auth";
import { ingestEvent, mapFrigateLabel, parseEventTimestamp } from "@/lib/events";

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!authorization.startsWith(prefix)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const auth = await recordHeartbeat(authorization.slice(prefix.length));
  if ("error" in auth) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json()) as {
    frigateName?: string;
    label?: string;
    startAt?: string | number;
    endAt?: string | number;
    frigateEventId?: string;
  };
  if (
    !body.frigateName ||
    !body.label ||
    body.startAt == null ||
    body.endAt == null
  ) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const label = mapFrigateLabel(body.label);
  if (!label) {
    return NextResponse.json({ error: "bad_label" }, { status: 400 });
  }
  const result = await ingestEvent(auth.siteId, {
    frigateName: body.frigateName,
    label,
    startAt: parseEventTimestamp(body.startAt),
    endAt: parseEventTimestamp(body.endAt),
    frigateEventId: body.frigateEventId,
  });
  if ("error" in result) {
    return NextResponse.json(result, { status: 400 });
  }
  return NextResponse.json(result);
}
