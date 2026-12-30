import { cookies } from "next/headers";
import { getIronSession } from "iron-session";
import { sessionOptions, type SessionData } from "./auth";

export async function getSession(): Promise<SessionData | null> {
  const session = await getIronSession<SessionData>(
    await cookies(),
    sessionOptions,
  );
  if (!session.userId || !session.orgId) {
    return null;
  }
  return { userId: session.userId, orgId: session.orgId };
}
