import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/password.server";

describe("account passwords", () => {
  it("accepts the password that was set and refuses any other", async () => {
    const stored = await hashPassword("Karty-2026-pass");
    expect(await verifyPassword("Karty-2026-pass", stored)).toBe(true);
    expect(await verifyPassword("Karty-2026-pasS", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  it("never stores the password itself and salts every hash", async () => {
    const first = await hashPassword("same-password");
    const second = await hashPassword("same-password");
    expect(first).not.toContain("same-password");
    expect(first).not.toBe(second);
  });

  it("refuses an account that has no password yet", async () => {
    expect(await verifyPassword("anything", null)).toBe(false);
    expect(await verifyPassword("anything", "")).toBe(false);
  });
});
