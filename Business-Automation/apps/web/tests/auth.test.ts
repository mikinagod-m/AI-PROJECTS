import { describe, it, expect } from "vitest";
import { registerOwner, verifyLogin } from "../src/lib/auth";

describe("registerOwner", () => {
  it("creates one org and returns userId and orgId", async () => {
    const result = await registerOwner({
      email: "owner@site.test",
      password: "correct-horse",
      orgName: "Site One",
    });
    expect(result.userId).toBeTruthy();
    expect(result.orgId).toBeTruthy();
  });
});

describe("verifyLogin", () => {
  it("returns ids for the correct password", async () => {
    await registerOwner({
      email: "login@site.test",
      password: "correct-horse",
      orgName: "Login Org",
    });
    const ok = await verifyLogin("login@site.test", "correct-horse");
    expect(ok?.userId).toBeTruthy();
  });

  it("returns null for a wrong password", async () => {
    await registerOwner({
      email: "bad@site.test",
      password: "correct-horse",
      orgName: "Bad Org",
    });
    const bad = await verifyLogin("bad@site.test", "nope");
    expect(bad).toBeNull();
  });
});
