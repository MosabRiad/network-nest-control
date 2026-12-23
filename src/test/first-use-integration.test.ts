// Optional integration against two isolated PostgreSQL test databases; never a production DB.
import { afterAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
vi.mock("@/lib/auth.server", () => ({
  readUser: async () => ({ role: "admin", username: "tester" }),
}));
vi.mock("@/lib/routers.server", () => ({
  syncRouter: async () => ({ ok: true, output: "" }),
  controlTunnel: async () => {},
  routerReading: async (s: unknown) => s,
}));
const enabled = Boolean(
  process.env["KARTY_TEST_PLATFORM_URL"] && process.env["KARTY_TEST_RADIUS_URL"],
);
const clients: postgres.Sql[] = [];
afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
});
describe.skipIf(!enabled)("first login on PostgreSQL", () => {
  it("keeps the trigger's second-precise end through absorption, package changes and suspension sync", async () => {
    process.env["PLATFORM_DATABASE_URL"] = process.env["KARTY_TEST_PLATFORM_URL"] ?? "";
    process.env["RADIUS_DATABASE_URL"] = process.env["KARTY_TEST_RADIUS_URL"] ?? "";
    const p = postgres(process.env["PLATFORM_DATABASE_URL"], { onnotice: () => {} });
    const r = postgres(process.env["RADIUS_DATABASE_URL"], { onnotice: () => {} });
    clients.push(p, r);
    await p`truncate subscribers, packages, managers, servers, plans cascade`;
    await r`truncate radcheck, radreply, radacct, karty_first_use`;
    await p`insert into plans(id,name) values ('test','test')`;
    await p`insert into managers(id,name,username,network,subdomain,plan_id,expires_at) values (1,'test','tester','test','testnet','test','2027-01-10')`;
    await p`insert into servers(id,manager_id,name,tunnel_ip,routeros,tunnel,api_port,state) values(1,1,'test-router','10.143.11.2','v7','l2tp',29434,'accepted')`;
    await p`insert into packages(id,manager_id,name,valid_minutes,time_minutes,price) values(1,1,'hour',60,0,1)`;
    await p`insert into subscribers(id,manager_id,package_id,username,password,first_name,expires_at,first_use) values (1,1,1,'card1','pass1','card','2027-01-01',true)`;
    const { syncRadius, firstUseReady, loadNetworkData } = await import("@/lib/subscribers.server");
    const { db, radiusDb } = await import("@/lib/db.server");
    clients.push(db(), radiusDb());
    expect(await firstUseReady()).toBe(true);
    expect(await syncRadius(1)).toBe(true);
    await r`insert into radacct(username,acctstarttime,nasipaddress,acctsessiontime,acctinputoctets,acctoutputoctets) values ('card1','2026-12-23T12:34:45Z','10.143.11.2',0,0,0)`;
    await p`update packages set valid_minutes = 120 where id = 1`;
    await loadNetworkData(1);
    const rows = await p<
      { started_at: string; expires_at: string }[]
    >`select started_at, expires_at from subscribers where id = 1`;
    expect(rows[0]).toMatchObject({
      started_at: "2026-12-23T12:34:45",
      expires_at: "2026-12-23T13:34:45",
    });
    await p`update subscribers set suspended = true where id = 1`;
    expect(await syncRadius(1)).toBe(true);
    const check = await r<
      { attribute: string; value: string }[]
    >`select attribute,value from radcheck where username = 'card1'`;
    expect(check).toContainEqual({ attribute: "Auth-Type", value: "Reject" });
    expect(check).toContainEqual({ attribute: "Expiration", value: "Dec 23 2026 13:34:45" });
    const count = await r<
      { count: number }[]
    >`select count(*)::int as count from karty_first_use where username = 'card1' and started_at is not null`;
    expect(count[0]?.count).toBe(1);
    await r`insert into radacct(username,acctstarttime) values('card1','2026-12-23T14:00:00Z')`;
    expect(
      (
        await r<
          { start: string }[]
        >`select to_char(started_at at time zone 'UTC','HH24:MI:SS') as start from karty_first_use where username = 'card1'`
      )[0]?.start,
    ).toBe("12:34:45");
    await r`insert into karty_first_use(username,valid_seconds,tz,not_after) values('card2',3600,'UTC','2026-12-23T13:00:00Z')`;
    await r`insert into radacct(username) values('card2')`;
    await r`update radacct set acctstarttime = '2026-12-23T12:34:45Z' where username = 'card2'`;
    expect(
      (
        await r<
          { ending: string }[]
        >`select to_char(ends_at at time zone 'UTC','HH24:MI:SS') as ending from karty_first_use where username = 'card2'`
      )[0]?.ending,
    ).toBe("13:00:00");
    await r`alter table radacct disable trigger karty_first_use_start`;
    expect(await firstUseReady()).toBe(false);
    await r`alter table radacct enable trigger karty_first_use_start`;
  });
  it("exports consistent JSON, rejects incomplete restore and restores a complete file", async () => {
    const { exportBackup, restoreBackup } = await import("@/lib/platform.server");
    const { db } = await import("@/lib/db.server");
    const snapshot = await exportBackup();
    expect(snapshot.ok).toBe(true);
    if (!snapshot.ok) throw new Error(snapshot.error);
    const file = JSON.parse(snapshot.json) as { tables: Record<string, unknown[]> };
    expect(file.tables["subscribers"]).toHaveLength(1);
    const incomplete = structuredClone(file);
    delete incomplete.tables["subscribers"];
    expect((await restoreBackup(incomplete, "RESTORE")).ok).toBe(false);
    expect((await db()<{ n: number }[]>`select count(*)::int as n from subscribers`)[0]?.n).toBe(1);
    await db()`update packages set name = 'changed' where id = 1`;
    expect((await restoreBackup(file, "WRONG")).ok).toBe(false);
    const result = await restoreBackup(file, "RESTORE");
    expect(result).toEqual({ ok: true });
    expect((await db()<{ name: string }[]>`select name from packages where id = 1`)[0]?.name).toBe(
      "hour",
    );
  });
});
