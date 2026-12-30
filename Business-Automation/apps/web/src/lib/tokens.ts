import { createHash, randomBytes } from "node:crypto";

export function generateSiteToken(): string {
  return `lookout_sit_${randomBytes(32).toString("hex")}`;
}

export function hashSiteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
