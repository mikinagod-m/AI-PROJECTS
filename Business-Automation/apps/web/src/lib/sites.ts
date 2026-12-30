import { prisma } from "./db";
import { generateSiteToken, hashSiteToken } from "./tokens";

export async function createSite(
  orgId: string,
  input: { name: string; timezone: string },
): Promise<{ siteId: string; deviceToken: string }> {
  const deviceToken = generateSiteToken();
  const tokenHash = hashSiteToken(deviceToken);
  const site = await prisma.site.create({
    data: {
      name: input.name,
      timezone: input.timezone,
      orgId,
      devices: {
        create: {
          tokenHash,
          lastHeartbeatAt: null,
        },
      },
    },
  });
  return { siteId: site.id, deviceToken };
}

export function siteInstallEnv(apiUrl: string, deviceToken: string): string {
  return `LOOKOUT_API_URL=${apiUrl}\nLOOKOUT_SITE_TOKEN=${deviceToken}\n`;
}

export async function getOrgSite(orgId: string) {
  return prisma.site.findFirst({
    where: { orgId },
    include: { cameras: true, devices: true },
  });
}
