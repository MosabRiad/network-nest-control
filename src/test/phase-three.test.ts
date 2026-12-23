import { describe, expect, it } from "vitest";
import {
  BACKUP_APP,
  BACKUP_TABLES,
  BACKUP_VERSION,
  activatedExpiry,
  backupError,
  batchCounts,
  csvAccounts,
  importPlan,
  isExpired,
  loginMinutes,
  nextServerIp,
  parseCsv,
  pendingValidity,
  planAllows,
  radiusRows,
  radiusSqlAccounts,
  usernameError,
  type Server,
} from "@/components/dashboard/rules";

describe("first-login validity", () => {
  it("counts from the first second, not when the card was generated", () => {
    const end = activatedExpiry("2026-12-23T12:34:45", 60);
    expect(end).toBe("2026-12-23T13:34:45");
    expect(isExpired(end, "2026-12-23T13:34:44")).toBe(false);
    expect(isExpired(end, "2026-12-23T13:34:45")).toBe(true);
    expect(pendingValidity({ firstUse: true, startedAt: null }, { validMinutes: 60 })).toBe(3600);
    expect(
      pendingValidity({ firstUse: true, startedAt: "2026-12-23T12:34:45" }, { validMinutes: 60 }),
    ).toBeNull();
  });
  it("bounds the first session and uses exact expiration after activation", () => {
    const sub = {
      firstUse: true,
      startedAt: null,
      password: "1234",
      sessions: 1,
      mac: "",
      expiresAt: "2027-01-01",
      suspended: false,
      service: "hotspot" as const,
      staticIp: "",
    };
    const pkg = { validMinutes: 60, timeMinutes: 0, downMbps: 10, upMbps: 2 };
    const network = { expiresAt: "2027-01-10", suspended: false };
    expect(radiusRows(sub, pkg, network, ["10.143.11.2"]).reply).toContainEqual({
      attribute: "Session-Timeout",
      op: ":=",
      value: "3600",
    });
    const active = { ...sub, startedAt: "2026-12-23T12:34:45", expiresAt: "2026-12-23T13:34:45" };
    const rows = radiusRows(active, pkg, network, ["10.143.11.2"]);
    expect(rows.check).toContainEqual({
      attribute: "Expiration",
      op: ":=",
      value: "Dec 23 2026 13:34:45",
    });
    expect(rows.reply.some((r) => r.attribute === "Session-Timeout")).toBe(false);
  });
});
describe("phase three safety rules", () => {
  const file = () => ({
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    kind: "database" as const,
    exportedAt: "2026-12-23",
    tables: Object.fromEntries(BACKUP_TABLES.map((t) => [t, [] as unknown[]])),
  });
  it("requires every database table before replacing records", () => {
    expect(backupError(file(), "database")).toBeNull();
    for (const table of BACKUP_TABLES) {
      const value = file();
      delete value.tables[table];
      expect(backupError(value, "database")).toContain(table);
    }
  });
  it("rejects invalid backup rows and a backup from a different environment", () => {
    const value = file();
    value.tables["plans"] = [null];
    expect(backupError(value, "database")).toBe("النسخة تالفة.");
    expect(backupError(file(), "panel")).not.toBeNull();
  });
  it("allows one-minute idle expiry", () => {
    expect(loginMinutes(1, false)).toBe(1);
    expect(loginMinutes(4, false)).toBe(4);
  });
  it("applies plan permissions to managers without restricting administration", () => {
    const plan = { permissions: { disconnect: false, cards: false, nas: false } };
    expect(planAllows({ role: "manager" }, plan, "disconnect")).toBe(false);
    expect(planAllows({ role: "manager" }, plan, "cards")).toBe(false);
    expect(planAllows({ role: "manager" }, plan, "nas")).toBe(false);
    expect(planAllows({ role: "admin" }, plan, "nas")).toBe(true);
  });
  it("allows changing a manager username but not duplicating another", () => {
    const managers = [
      { id: 1, username: "ali" },
      { id: 2, username: "omar" },
    ];
    expect(usernameError("new-ali", managers, 1)).toBeNull();
    expect(usernameError("omar", managers, 1)).not.toBeNull();
    expect(usernameError("ali", managers, 1)).toBeNull();
  });
  it("reuses an IP freed by permanent deletion", () => {
    const servers = [{ ip: "10.143.11.2" }, { ip: "10.143.11.3" }] as Server[];
    expect(nextServerIp(servers)).toBe("10.143.11.4");
    expect(nextServerIp(servers.filter((s) => s.ip !== "10.143.11.2"))).toBe("10.143.11.2");
  });
  it("counts total and used cards separately", () => {
    const fresh = {
      suspended: false,
      expiresAt: "2027-01-01",
      onlineServerId: null,
      usedBytes: 0,
      usedSeconds: 0,
      firstUsedAt: null,
    };
    expect(
      batchCounts([fresh, { ...fresh, usedSeconds: 1 }, { ...fresh, usedBytes: 2 }], "2026-12-23"),
    ).toMatchObject({ total: 3, used: 2, fresh: 1 });
  });
});
describe("foreign RADIUS import", () => {
  it("reads quoted CSV and maps named columns without losing a comma in a name", () => {
    const result = csvAccounts(
      parseCsv('username,password,name\nuser1,pass1,"Ali, Ahmad"\nuser2,pass2,Omar'),
      "UTC",
    );
    expect(result.accounts).toHaveLength(2);
    expect(result.accounts[0]?.name).toBe("Ali, Ahmad");
  });
  it("reads credentials from SQL without executing the file", () => {
    const result = radiusSqlAccounts(
      "INSERT INTO radcheck (id,username,attribute,op,value) VALUES (1,'user1','Cleartext-Password',':=','pass1'); DROP TABLE admins;",
      "UTC",
    );
    expect(result.accounts).toHaveLength(1);
    expect(result.accounts[0]).toMatchObject({ username: "user1", password: "pass1" });
  });
  it("never overwrites another network and updates duplicates only when chosen", () => {
    const accounts = ["fresh", "mine", "other"].map((username) => ({
      username,
      password: "pass1",
      name: "",
      mobile: "",
      expiresAt: null,
    }));
    const plan = importPlan(accounts, new Set(["mine"]), new Set(["other"]), true);
    expect(plan.add.map((a) => a.username)).toEqual(["fresh"]);
    expect(plan.update.map((a) => a.username)).toEqual(["mine"]);
    expect(plan.skipped).toBe(1);
    expect(importPlan(accounts, new Set(["mine"]), new Set(["other"]), false).skipped).toBe(2);
  });
});
