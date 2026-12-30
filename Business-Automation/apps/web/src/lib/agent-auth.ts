import { prisma } from "./db";
import { hashSiteToken } from "./tokens";

export async function recordHeartbeat(
  token: string,
): Promise<{ siteId: string } | { error: "unauthorized" }> {
  const tokenHash = hashSiteToken(token);
  const device = await prisma.siteDevice.findFirst({ where: { tokenHash } });
  if (!device) {
    return { error: "unauthorized" };
  }
  await prisma.siteDevice.update({
    where: { id: device.id },
    data: { lastHeartbeatAt: new Date() },
  });
  return { siteId: device.siteId };
}
