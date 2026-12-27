import { describe, expect, it } from "vitest";
import { nextBatchName, networkSettingsOf, cardsToDelete } from "@/components/dashboard/rules";

describe("automatic batch name", () => {
  it("uses M followed by day/month and a daily sequence", () => {
    expect(nextBatchName("2026-12-27", [])).toBe("M2712-1");
    expect(nextBatchName("2026-12-27", ["M2712-1", "M2712-3", "M2612-9", "manual"])).toBe("M2712-4");
    expect(nextBatchName("2026-12-28", ["M2712-1"])).toBe("M2812-1");
  });
  it("ignores a custom suffix and advances after the highest existing number", () => {
    expect(nextBatchName("2026-12-27", ["M2712-12", "M2712-2", "M2712-note"])).toBe("M2712-13");
  });
});

describe("new card deletion defaults", () => {
  it("defaults both expiry and spent time to 3 days", () => {
    expect(networkSettingsOf(undefined)).toMatchObject({ cardDeleteDays: 3, cardQuotaDeleteDays: 3 });
  });
  it("deletes an expired card only after the full 3 days", () => {
    const card = { id: 1, batchId: 1, expiresAt: "2026-12-27T12:00:00", timeUp: false, lastLoginAt: "" };
    const policy = networkSettingsOf(undefined);
    expect(cardsToDelete([card], policy, Date.parse("2026-12-30T11:59:59Z"))).toEqual([]);
    expect(cardsToDelete([card], policy, Date.parse("2026-12-30T12:00:00Z"))).toEqual([1]);
  });
  it("deletes a time-exhausted card after 3 days from last login", () => {
    const card = { id: 2, batchId: 1, expiresAt: "2027-06-01", timeUp: true, lastLoginAt: "2026-12-27T12:00:00" };
    const policy = networkSettingsOf(undefined);
    expect(cardsToDelete([card], policy, Date.parse("2026-12-30T11:59:59Z"))).toEqual([]);
    expect(cardsToDelete([card], policy, Date.parse("2026-12-30T12:00:00Z"))).toEqual([2]);
  });
});