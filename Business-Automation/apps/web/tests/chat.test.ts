import { describe, it, expect } from "vitest";
import { parseChatIntent } from "../src/lib/chat-intent";
import { answerChat } from "../src/lib/chat";
import { registerOwner } from "../src/lib/auth";
import { createSite } from "../src/lib/sites";

describe("parseChatIntent", () => {
  it("maps who came in last to person", () => {
    expect(parseChatIntent("who came in last?")).toEqual({
      kind: "last_label",
      label: "person",
    });
  });
});

describe("answerChat", () => {
  it("returns Site unreachable. when the site is offline", async () => {
    const { orgId } = await registerOwner({
      email: "chat@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId } = await createSite(orgId, { name: "S", timezone: "UTC" });
    const reply = await answerChat(siteId, "who came in last?");
    expect(reply).toEqual({
      ok: false,
      code: "site_unreachable",
      text: "Site unreachable.",
    });
  });

  it("returns no-match copy when online but no events", async () => {
    const { orgId } = await registerOwner({
      email: "chat2@test",
      password: "correct-horse",
      orgName: "Org",
    });
    const { siteId, deviceToken } = await createSite(orgId, {
      name: "S",
      timezone: "UTC",
    });
    const { recordHeartbeat } = await import("../src/lib/agent-auth");
    await recordHeartbeat(deviceToken);
    const reply = await answerChat(siteId, "who came in last?");
    expect(reply.ok).toBe(false);
    if (!reply.ok) {
      expect(reply.code).toBe("no_match");
      expect(reply.text).toBe("No matching event in that window");
    }
  });
});
