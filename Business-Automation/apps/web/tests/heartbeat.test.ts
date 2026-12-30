import { describe, it, expect } from "vitest";
import { isSiteOnline } from "../src/lib/site-status";
import { registerOwner } from "../src/lib/auth";
import { createSite } from "../src/lib/sites";
import { recordHeartbeat } from "../src/lib/agent-auth";

describe("isSiteOnline", () => {
  const now = new Date("2026-12-30T12:00:00Z");
  it("is offline when heartbeat is missing", () => {
    expect(isSiteOnline(null, now)).toBe(false);
  });
  it("is online within 90 seconds", () => {
    expect(isSiteOnline(new Date("2026-12-30T11:59:00Z"), now)).toBe(true);
  });
  it("is offline after 90 seconds", () => {
    expect(isSiteOnline(new Date("2026-12-30T11:58:29Z"), now)).toBe(false);
  });
});

describe("recordHeartbeat", () => {
  it("rejects a bad token", async () => {
    const result = await recordHeartbeat("lookout_sit_nope");
    expect(result).toEqual({ error: "unauthorized" });
  });
  it("sets lastHeartbeatAt for a valid token", async () => {
    const { orgId } = await registerOwner({
      email: "hb@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { deviceToken } = await createSite(orgId, {
      name: "House",
      timezone: "UTC",
    });
    const result = await recordHeartbeat(deviceToken);
    expect("siteId" in result).toBe(true);
  });
});
