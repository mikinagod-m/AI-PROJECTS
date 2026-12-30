import { describe, it, expect } from "vitest";
import { chatReplyToView } from "../src/lib/chat";

describe("chatReplyToView", () => {
  it("surfaces site unreachable copy", () => {
    expect(
      chatReplyToView({
        ok: false,
        code: "site_unreachable",
        text: "Site unreachable.",
      }).message,
    ).toBe("Site unreachable.");
  });

  it("surfaces camera, time, and clipId on success", () => {
    expect(
      chatReplyToView({
        ok: true,
        text: "A person entered.",
        cameraName: "Reception",
        occurredAt: new Date("2026-12-30T12:00:00Z"),
        clipId: "clip-1",
      }),
    ).toEqual({
      message: "A person entered.",
      cameraName: "Reception",
      occurredAt: "2026-12-30T12:00:00.000Z",
      clipId: "clip-1",
    });
  });
});
