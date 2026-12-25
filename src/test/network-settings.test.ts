import { beforeEach, describe, expect, it, vi } from "vitest";
import { accessRedirect, connectionTimeLabel, radiusRows } from "@/components/dashboard/rules";

const state = vi.hoisted(() => ({
  user: null as null | { role: "admin"; username: string } | { role: "manager"; username: string; managerId: number; subdomain: string },
  sql: vi.fn(async (..._args: unknown[]) => [{ id: 7 }]),
  sync: vi.fn(async (_id: number) => true),
}));
vi.mock("@/lib/auth.server", () => ({ readUser: async () => state.user }));
vi.mock("@/lib/db.server", () => ({ db: () => state.sql }));
vi.mock("@/lib/subscribers.server", () => ({ syncRadius: state.sync }));
vi.mock("@/lib/routers.server", () => ({}));
vi.mock("@/lib/designs.server", () => ({}));
import { saveNetworkSettings } from "@/lib/platform.server";

beforeEach(() => { state.user = null; state.sql.mockClear(); state.sync.mockClear(); state.sync.mockResolvedValue(true); });
describe("network idle settings", () => {
  it("refuses a signed-out visitor or an admin on the owner-only endpoint", async () => {
    expect((await saveNetworkSettings({ idleMinutes: 3, endHour: null, cardDeleteDays: 30, cardQuotaDeleteDays: 30, purgeHistory: true })).ok).toBe(false);
    state.user = { role: "admin", username: "admin" };
    expect((await saveNetworkSettings({ idleMinutes: 3, endHour: null, cardDeleteDays: 30, cardQuotaDeleteDays: 30, purgeHistory: true })).ok).toBe(false);
    expect(state.sql).not.toHaveBeenCalled();
  });
  it("saves only the session owner's network and resynchronizes its accounts", async () => {
    state.user = { role: "manager", username: "owner", managerId: 7, subdomain: "net" };
    expect(await saveNetworkSettings({ idleMinutes: 3, endHour: null, cardDeleteDays: 30, cardQuotaDeleteDays: 30, purgeHistory: true })).toEqual({ ok: true });
    expect(state.sql.mock.calls[0]?.slice(1)).toEqual([3, null, 30, 30, true, 7]);
    expect(state.sync).toHaveBeenCalledWith(7);
  });
  it("accepts one minute and zero, but refuses fractions and out-of-range settings", async () => {
    state.user = { role: "manager", username: "owner", managerId: 7, subdomain: "net" };
    for (const value of [-1, 0.5, 1441]) expect((await saveNetworkSettings({ idleMinutes: value, endHour: null, cardDeleteDays: 30, cardQuotaDeleteDays: 30, purgeHistory: true })).ok).toBe(false);
    expect(state.sql).not.toHaveBeenCalled();
    expect((await saveNetworkSettings({ idleMinutes: 1, endHour: null, cardDeleteDays: 30, cardQuotaDeleteDays: 30, purgeHistory: true })).ok).toBe(true);
    expect((await saveNetworkSettings({ idleMinutes: 0, endHour: null, cardDeleteDays: 30, cardQuotaDeleteDays: 30, purgeHistory: true })).ok).toBe(true);
  });
  it("does not report success when RADIUS synchronization fails", async () => {
    state.user = { role: "manager", username: "owner", managerId: 7, subdomain: "net" };
    state.sync.mockResolvedValue(false);
    expect((await saveNetworkSettings({ idleMinutes: 3, endHour: null, cardDeleteDays: 30, cardQuotaDeleteDays: 30, purgeHistory: true })).ok).toBe(false);
  });
  it("allows the network owner to open system settings", () => {
    expect(accessRedirect({ guarded: true, admin: false, label: "net", path: "/settings",
      user: { role: "manager", username: "owner", managerId: 7, subdomain: "net" } })).toBeNull();
  });
});
describe("time and account policy", () => {
  it("keeps exact remaining seconds while showing Arabic units", () => {
    expect(connectionTimeLabel(18000)).toBe("5 ساعة");
    expect(connectionTimeLabel(4500)).toBe("1 ساعة و15 دقيقة");
    expect(connectionTimeLabel(3725)).toBe("1 ساعة و2 دقيقة و5 ثانية");
    expect(connectionTimeLabel(0)).toBe("0 دقيقة");
  });
  it("applies one network policy to card and ordinary account without locking observed MAC", () => {
    const common = { password: "p", sessions: 1, mac: "", expiresAt: "2027-01-01", suspended: false, service: "hotspot" as const };
    const network = { expiresAt: "2027-02-01", suspended: false, idleMinutes: 1 };
    for (const firstUse of [true, false]) {
      const rows = radiusRows({ ...common, firstUse }, undefined, network, ["10.143.11.2"]);
      expect(rows.reply).toContainEqual({ attribute: "Idle-Timeout", op: ":=", value: "60" });
      expect(rows.check.some(r => r.attribute === "Calling-Station-Id")).toBe(false);
    }
  });
});
