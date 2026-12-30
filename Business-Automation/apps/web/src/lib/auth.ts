import bcrypt from "bcrypt";
import type { SessionOptions } from "iron-session";
import { prisma } from "./db";

export type SessionData = {
  userId: string;
  orgId: string;
};

function sessionPassword(): string {
  if (process.env.SESSION_SECRET) {
    return process.env.SESSION_SECRET;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET is required in production");
  }
  return "lookout-dev-session-secret-32chars";
}

export const sessionOptions: SessionOptions = {
  password: sessionPassword(),
  cookieName: "lookout_session",
  cookieOptions: {
    secure: true,
    httpOnly: true,
    sameSite: "lax",
  },
};

export async function registerOwner(input: {
  email: string;
  password: string;
  orgName: string;
}): Promise<{ userId: string; orgId: string }> {
  const passwordHash = await bcrypt.hash(input.password, 10);
  return prisma.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: { name: input.orgName },
    });
    const user = await tx.user.create({
      data: {
        email: input.email,
        passwordHash,
        orgId: org.id,
      },
    });
    return { userId: user.id, orgId: org.id };
  });
}

export async function verifyLogin(
  email: string,
  password: string,
): Promise<{ userId: string; orgId: string } | null> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return null;
  }
  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) {
    return null;
  }
  return { userId: user.id, orgId: user.orgId };
}
