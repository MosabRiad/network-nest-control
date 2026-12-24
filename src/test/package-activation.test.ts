import { describe, expect, it } from "vitest";
import { accountLeft, isExpired, packageActivation, radiusRows } from "@/components/dashboard/rules";

describe("package-owned account activation", () => {
  const networkEnd = "2027-11-26";
  it("waits for first login instead of counting validity from creation", () => {
    const account = packageActivation(120, null, networkEnd);
    expect(account.startedAt).toBeNull();
    expect(account.firstUse).toBe(true);
    expect(accountLeft({ ...account, usedSeconds: 0 }, { timeMinutes: 120, validMinutes: 120 }, "2026-12-24T10:00:00")).toBe(7200);
  });
  it("keeps reducing validity while disconnected after ten minutes of use", () => {
    const account = packageActivation(120, "2026-12-24T10:00:00", networkEnd);
    expect(account.expiresAt).toBe("2026-12-24T12:00:00");
    expect(accountLeft({ ...account, usedSeconds: 600 }, { timeMinutes: 120, validMinutes: 120 }, "2026-12-24T10:30:00")).toBe(5400);
  });
  it("converts a used six-hour account from its original login, not today's migration", () => {
    const account = packageActivation(360, "2026-12-23T20:00:00", networkEnd);
    expect(account.expiresAt).toBe("2026-12-24T02:00:00");
    expect(isExpired(account.expiresAt, "2026-12-24T10:00:00")).toBe(true);
    expect(accountLeft({ ...account, usedSeconds: 155 }, { timeMinutes: 360, validMinutes: 360 }, "2026-12-24T10:00:00")).toBe(0);
  });
  it("never extends validity past the network subscription", () => {
    expect(packageActivation(360, "2026-12-24T10:00:00", "2026-12-24T11:00:00").expiresAt).toBe("2026-12-24T11:00:00");
  });
  it("writes the six-hour first-login timeout and cumulative time limit", () => {
    const activation = packageActivation(360, null, networkEnd);
    const rows = radiusRows({ ...activation, password: "12", sessions: 1, mac: "", suspended: false, service: "hotspot" },
      { downMbps: 1, upMbps: 1, validMinutes: 360, timeMinutes: 360 },
      { expiresAt: networkEnd, suspended: false }, ["10.143.11.3"]);
    expect(rows.reply).toContainEqual({ attribute: "Session-Timeout", op: ":=", value: "21600" });
    expect(rows.check).toContainEqual({ attribute: "Max-All-Session", op: ":=", value: "21600" });
  });
});