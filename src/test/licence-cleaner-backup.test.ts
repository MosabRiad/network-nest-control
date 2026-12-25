import { describe, expect, it } from "vitest";
import {
  activityActor,
  backupError,
  cpuUsage,
  formatLicense,
  licenseNumber,
  licenseView,
  networkSettingsError,
  networkSettingsOf,
  orphanNames,
  pageOf,
  remapNetworkBackup,
  restoreConflicts,
  sessionsCleanable,
  uptimeLabel,
  accessRedirect,
  type Manager,
  type NetworkTables,
} from "@/components/dashboard/rules";

const manager: Manager = {
  id: 7,
  name: "مصعب",
  username: "mosab",
  network: "شبكة الرياض",
  subdomain: "riyadh",
  planId: "pro",
  expiresAt: "2027-01-10",
  suspended: false,
  licenseNo: "KRT-1A2B-3C4D-5E6F",
  createdAt: "2026-10-01",
};
const running = { state: "running" as const, label: "يعمل", reason: "" };

describe("a network's licence", () => {
  it("shows the saved number, the plan's limit, both dates and the days left", () => {
    expect(licenseView(manager, { maxActiveSubscribers: 1000 }, running, "2026-12-25")).toEqual({
      number: "KRT-1A2B-3C4D-5E6F",
      state: "running",
      label: "فعّالة",
      limit: 1000,
      startedAt: "2026-10-01",
      expiresAt: "2027-01-10",
      daysLeft: 16,
    });
  });
  it("never counts below zero days and names an ended licence by its state", () => {
    const ended = { state: "expired" as const, label: "منتهي", reason: "" };
    const view = licenseView(manager, undefined, ended, "2027-02-01");
    expect(view.daysLeft).toBe(0);
    expect(view.label).toBe("منتهي");
    expect(view.limit).toBe(0);
  });
  it("keeps one number per network and formats a drawn one", () => {
    expect(licenseNumber({ id: 3 })).toBe("KRT-0000-0000-0003");
    expect(licenseNumber({ id: 3 })).toBe(licenseNumber({ id: 3 }));
    expect(licenseNumber({ id: 3 })).not.toBe(licenseNumber({ id: 4 }));
    expect(formatLicense("a1b2c3d4e5f6")).toBe("KRT-A1B2-C3D4-E5F6");
  });
});

describe("card cleanup days of a network", () => {
  const base = { idleMinutes: 0, endHour: null, purgeHistory: true };
  it("refuses 0 and accepts 1 to 365 days", () => {
    expect(networkSettingsError({ ...base, cardDeleteDays: 0, cardQuotaDeleteDays: 5 })).not.toBeNull();
    expect(networkSettingsError({ ...base, cardDeleteDays: 5, cardQuotaDeleteDays: 0 })).not.toBeNull();
    expect(networkSettingsError({ ...base, cardDeleteDays: 1, cardQuotaDeleteDays: 1 })).toBeNull();
    expect(networkSettingsError({ ...base, cardDeleteDays: 365, cardQuotaDeleteDays: 365 })).toBeNull();
    expect(networkSettingsError({ ...base, cardDeleteDays: 366, cardQuotaDeleteDays: 1 })).not.toBeNull();
  });
  it("offers a real period and history deletion when the network saved none", () => {
    const shown = networkSettingsOf({ ...manager, cardDeleteDays: 0, cardQuotaDeleteDays: 0 });
    expect(shown.cardDeleteDays).toBeGreaterThanOrEqual(1);
    expect(shown.cardQuotaDeleteDays).toBeGreaterThanOrEqual(1);
    expect(shown.purgeHistory).toBe(true);
    expect(networkSettingsOf({ ...manager, cardDeleteDays: 2, purgeHistory: false })).toMatchObject({
      cardDeleteDays: 2,
      purgeHistory: false,
    });
  });
});

describe("a network's own backup", () => {
  const tables: NetworkTables = {
    packages: [{ id: 10, manager_id: 1, name: "ساعة", server_id: 900 }],
    card_batches: [{ id: 20, manager_id: 1, package_id: 10, name: "دفعة" }],
    subscribers: [
      { id: 30, manager_id: 1, package_id: 10, batch_id: 20, server_id: 55, username: "c1001" },
      { id: 31, manager_id: 1, package_id: 10, batch_id: null, server_id: 900, username: "ali" },
    ],
    card_designs: [{ id: 40, manager_id: 1, name: "تصميم" }],
  };
  const ids = { packages: [101], card_batches: [201], subscribers: [301, 302], card_designs: [401] };
  it("moves every row to the restoring network with fresh numbers and its own routers only", () => {
    const out = remapNetworkBackup(tables, 7, ids, [55]);
    if (typeof out === "string") throw new Error(out);
    expect(out.packages[0]).toMatchObject({ id: 101, manager_id: 7, server_id: null });
    expect(out.card_batches[0]).toMatchObject({ id: 201, manager_id: 7, package_id: 101 });
    expect(out.subscribers[0]).toMatchObject({ id: 301, manager_id: 7, package_id: 101, batch_id: 201, server_id: 55 });
    expect(out.subscribers[1]).toMatchObject({ id: 302, manager_id: 7, batch_id: null, server_id: null });
    expect(out.card_designs[0]).toMatchObject({ id: 401, manager_id: 7 });
  });
  it("refuses a file whose account points at a package it does not hold, or repeats a name", () => {
    const broken = { ...tables, subscribers: [{ id: 30, package_id: 99, batch_id: null, username: "x1" }] };
    expect(typeof remapNetworkBackup(broken, 7, { ...ids, subscribers: [301] }, [])).toBe("string");
    const twice = { ...tables, subscribers: [tables.subscribers[1]!, { ...tables.subscribers[1]!, id: 32 }] };
    expect(typeof remapNetworkBackup(twice, 7, ids, [])).toBe("string");
  });
  it("finds the usernames another network already uses", () => {
    expect(restoreConflicts(["ali", "c1001", "sara"], ["c1001", "omar"])).toEqual(["c1001"]);
    expect(restoreConflicts(["ali"], [])).toEqual([]);
  });
  it("accepts only a network backup, never the platform's full backup", () => {
    const file = { app: "karty-online", version: 1, kind: "network", exportedAt: "", tables };
    expect(backupError(file, "network")).toBeNull();
    expect(backupError({ ...file, kind: "database" }, "network")).not.toBeNull();
    expect(backupError({ ...file, tables: { packages: [] } }, "network")).not.toBeNull();
    expect(backupError(file, "database")).not.toBeNull();
  });
});

describe("table cleaner", () => {
  it("names only the usernames the panel no longer has", () => {
    expect(orphanNames(["a", "b", "b", "", "c"], ["b"])).toEqual(["a", "c"]);
    expect(orphanNames(["a"], ["a"])).toEqual([]);
  });
  it("keeps old sessions of accounts still measured from them", () => {
    expect(sessionsCleanable({ timeMinutes: 0, startedAt: "2026-12-01T10:00:00" })).toBe(true);
    expect(sessionsCleanable({ timeMinutes: 60, startedAt: "2026-12-01T10:00:00" })).toBe(false);
    expect(sessionsCleanable({ timeMinutes: 0, startedAt: null })).toBe(false);
  });
});

describe("activity log, pages and server readings", () => {
  it("tells the owner who acted without naming the administration's account", () => {
    expect(activityActor("mosab", "mosab")).toBe("mosab");
    expect(activityActor("root-admin", "mosab")).toBe("إدارة المنصة");
    expect(activityActor("system", "mosab")).toBe("النظام (تلقائي)");
  });
  it("opens the activity log and the subscriber page for a manager, the cleaner for the administration only", () => {
    const owner = { role: "manager" as const, username: "mosab", managerId: 7, subdomain: "riyadh" };
    const visit = (path: string) =>
      accessRedirect({ guarded: true, user: owner, label: "riyadh", admin: false, path });
    expect(visit("/activity")).toBeNull();
    expect(visit("/subscriber")).toBeNull();
    expect(visit("/cleaner")).toBe("/customers");
  });
  it("draws 50 rows a page and falls back to the last page", () => {
    const rows = Array.from({ length: 120 }, (_, i) => i);
    expect(pageOf(rows, 1).rows).toHaveLength(50);
    expect(pageOf(rows, 3)).toMatchObject({ page: 3, pages: 3 });
    expect(pageOf(rows, 3).rows).toEqual(rows.slice(100));
    expect(pageOf(rows, 9).page).toBe(3);
    expect(pageOf([], 1)).toEqual({ rows: [], page: 1, pages: 1 });
  });
  it("words the server's uptime with its two largest parts", () => {
    expect(uptimeLabel(12 * 86_400 + 5 * 3600 + 40 * 60)).toBe("12 يوم و5 ساعة");
    expect(uptimeLabel(3 * 3600 + 7 * 60)).toBe("3 ساعة و7 دقيقة");
    expect(uptimeLabel(59)).toBe("0 دقيقة");
  });
  it("measures processor use between two readings", () => {
    const before = "cpu  100 0 100 800 0 0 0 0 0 0\ncpu0 1 2 3 4";
    const after = "cpu  150 0 150 900 0 0 0 0 0 0\ncpu0 1 2 3 4";
    expect(cpuUsage(before, after)).toBe(50);
    expect(cpuUsage(before, before)).toBeNull();
    expect(cpuUsage("", after)).toBeNull();
  });
});

describe("usernames per network", () => {
  it("names an account for FreeRADIUS by its network and reads the username back", async () => {
    const { radiusName, bareName, accessRedirect, ACTIVITY_KEEP } = await import("@/components/dashboard/rules");
    expect(radiusName(7, "ali")).toBe("7/ali");
    expect(radiusName(8, "ali")).not.toBe(radiusName(7, "ali"));
    expect(bareName("7/ali")).toBe("ali");
    expect(bareName("ali")).toBe("ali");
    expect(ACTIVITY_KEEP).toBe(20);
    const owner = { role: "manager" as const, username: "o", managerId: 7, subdomain: "net" };
    expect(accessRedirect({ guarded: true, user: owner, label: "net", admin: false, path: "/license" })).toBeNull();
  });
});
