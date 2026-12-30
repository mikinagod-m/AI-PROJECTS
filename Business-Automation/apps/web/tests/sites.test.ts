import { describe, it, expect } from "vitest";
import { registerOwner } from "../src/lib/auth";
import { createSite } from "../src/lib/sites";
import { hashSiteToken } from "../src/lib/tokens";
import { prisma } from "../src/lib/db";

describe("createSite", () => {
  it("returns a lookout_sit_ token and stores only the hash", async () => {
    const { orgId } = await registerOwner({
      email: "site@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId, deviceToken } = await createSite(orgId, {
      name: "House",
      timezone: "Africa/Lagos",
    });
    expect(deviceToken.startsWith("lookout_sit_")).toBe(true);
    const device = await prisma.siteDevice.findFirst({ where: { siteId } });
    expect(device?.tokenHash).toBe(hashSiteToken(deviceToken));
    expect(device?.tokenHash).not.toBe(deviceToken);
  });

  it("builds an install env block with the one-time token", async () => {
    const { siteInstallEnv } = await import("../src/lib/sites");
    expect(
      siteInstallEnv("https://app.example.com", "lookout_sit_abc"),
    ).toBe(
      "LOOKOUT_API_URL=https://app.example.com\nLOOKOUT_SITE_TOKEN=lookout_sit_abc\n",
    );
  });
});
