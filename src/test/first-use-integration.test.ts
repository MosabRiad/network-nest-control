// Optional integration against two isolated PostgreSQL test databases; never a production DB.
import { radiusExpiration } from "@/components/dashboard/rules";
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
    await r`truncate radcheck, radreply, radacct, karty_first_use, karty_meta, karty_nas`;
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
    // The router stamps the login two minutes ago: its clock agrees with the server's.
    const second = (ms: number) => new Date(ms).toISOString().slice(0, 19);
    const login = Math.floor(Date.now() / 1000) * 1000 - 120_000;
    const [startedAt, endsAt] = [second(login), second(login + 3_600_000)];
    await r`insert into radacct(acctsessionid,acctuniqueid,username,acctstarttime,nasipaddress,acctsessiontime,acctinputoctets,acctoutputoctets) values ('s1','u1','card1',${new Date(login)},'10.143.11.2',0,0,0)`;
    await p`update packages set valid_minutes = 120 where id = 1`;
    await loadNetworkData(1, true);
    const rows = await p<
      { started_at: string; expires_at: string }[]
    >`select started_at, expires_at from subscribers where id = 1`;
    expect(rows[0]).toMatchObject({
      started_at: startedAt,
      expires_at: endsAt,
    });
    await p`update subscribers set suspended = true where id = 1`;
    expect(await syncRadius(1)).toBe(true);
    const check = await r<
      { attribute: string; value: string }[]
    >`select attribute,value from radcheck where username = 'card1'`;
    expect(check).toContainEqual({ attribute: "Auth-Type", value: "Reject" });
    expect(check).toContainEqual({
      attribute: "Expiration",
      value: radiusExpiration(endsAt, -new Date(login).getTimezoneOffset()),
    });
    const count = await r<
      { count: number }[]
    >`select count(*)::int as count from karty_first_use where username = 'card1' and started_at is not null`;
    expect(count[0]?.count).toBe(1);
    await r`insert into radacct(acctsessionid,acctuniqueid,nasipaddress,username,acctstarttime) values('s2','u2','10.143.11.2','card1',${new Date(login + 60_000)})`;
    expect(
      (
        await r<
          { start: string }[]
        >`select to_char(started_at at time zone 'UTC','HH24:MI:SS') as start from karty_first_use where username = 'card1'`
      )[0]?.start,
    ).toBe(startedAt.slice(11));
    // A card never outlives its network: the end stops at the network's own.
    const networkEnd = login + 600_000;
    await r`insert into karty_first_use(username,valid_seconds,tz,not_after) values('card2',3600,'UTC',${new Date(networkEnd)})`;
    await r`insert into radacct(acctsessionid,acctuniqueid,nasipaddress,username) values('s3','u3','10.143.11.2','card2')`;
    await r`update radacct set acctstarttime = ${new Date(login)} where username = 'card2'`;
    expect(
      (
        await r<
          { ending: string }[]
        >`select to_char(ends_at at time zone 'UTC','HH24:MI:SS') as ending from karty_first_use where username = 'card2'`
      )[0]?.ending,
    ).toBe(second(networkEnd).slice(11));
    // A router whose clock is two hours ahead: the validity starts on the server's clock.
    await r`insert into karty_first_use(username,valid_seconds,tz) values('card3',300,'UTC')`;
    await r`insert into radacct(acctsessionid,acctuniqueid,nasipaddress,username,acctstarttime) values('s4','u4','10.143.11.2','card3',${new Date(Date.now() + 7_200_000)})`;
    const skew = await r<{ late: number; length: number }[]>`
      select abs(extract(epoch from started_at - now()))::float8 as late,
             extract(epoch from ends_at - started_at)::float8 as length
      from karty_first_use where username = 'card3'`;
    expect(skew[0]?.late).toBeLessThan(5);
    expect(skew[0]?.length).toBe(300);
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
  it("limits a two-router network by a group and repairs accounts written with the old pattern", async () => {
    const p = postgres(process.env["PLATFORM_DATABASE_URL"] ?? "", { onnotice: () => {} });
    const r = postgres(process.env["RADIUS_DATABASE_URL"] ?? "", { onnotice: () => {} });
    clients.push(p, r);
    await p`truncate subscribers, packages, managers, servers, plans cascade`;
    await r`truncate radcheck, radreply, radacct, radusergroup, radgroupcheck, karty_first_use, karty_meta, karty_nas`;
    await p`insert into plans(id,name) values ('test','test')`;
    await p`insert into managers(id,name,username,network,subdomain,plan_id,expires_at) values (1,'test','tester','test','testnet','test','2027-01-10')`;
    await p`insert into servers(id,manager_id,name,tunnel_ip,routeros,tunnel,api_port,state) values
      (1,1,'a','10.143.11.2','v7','l2tp',29434,'accepted'),(2,1,'b','10.143.11.3','v7','l2tp',29435,'accepted')`;
    await p`update managers set idle_minutes = 3 where id = 1`;
    await p`insert into packages(id,manager_id,name,valid_minutes,time_minutes,idle_minutes,price) values(1,1,'card',60,300,3,1)`;
    await p`insert into subscribers(id,manager_id,package_id,username,password,first_name,expires_at,service) values
      (1,1,1,'5946','5946','card','2027-01-01','hotspot'),(2,1,1,'5947','5947','card','2027-01-01','hotspot')`;
    // What the previous version wrote: FreeRADIUS cannot read it and refuses the account.
    await r`insert into radcheck(username,attribute,op,value) values
      ('5946','Cleartext-Password',':=','5946'),('5946','NAS-IP-Address','=~','^(10[.]143[.]11[.]2|10[.]143[.]11[.]3)$')`;
    // The repair runs once per server process; a fresh module stands for the restart after an update.
    vi.resetModules();
    const { loadLiveSessions, loadNetworkData, syncRadius } = await import("@/lib/subscribers.server");
    const fresh = await import("@/lib/db.server");
    clients.push(fresh.db(), fresh.radiusDb());
    await loadNetworkData(1, true);
    const nas = () =>
      r<{ username: string; op: string; value: string }[]>`
        select username, op, value from radcheck where attribute = 'NAS-IP-Address' order by username`;
    expect(await nas()).toEqual([]);
    const members = await r<{ username: string; groupname: string }[]>`
      select username, groupname from radusergroup order by username`;
    expect(members.map((m) => m.username)).toEqual(["5946", "5947"]);
    const name = members[0]?.groupname ?? "";
    expect(members[1]?.groupname).toBe(name);
    const group = () =>
      r<{ attribute: string; op: string; value: string }[]>`
        select attribute, op, value from radgroupcheck where groupname = ${name} order by id`;
    expect(await group()).toEqual([
      { attribute: "NAS-IP-Address", op: "!=", value: "10.143.11.2" },
      { attribute: "NAS-IP-Address", op: "!=", value: "10.143.11.3" },
      { attribute: "Auth-Type", op: ":=", value: "Reject" },
    ]);
    expect(
      await r`select value from radreply where username = '5946' and attribute = 'Idle-Timeout'`,
    ).toEqual([{ value: "180" }]);
    await r`insert into radacct(acctsessionid,acctuniqueid,username,nasipaddress,acctstarttime,callingstationid,acctsessiontime,acctinputoctets,acctoutputoctets)
      values('usage-s','usage-u','5946','10.143.11.2',${new Date(Date.now() - 30_000).toISOString()},'AA-BB-CC-11-22-33',65,1024,2048)`;
    const loaded = (await loadNetworkData(1, true)).subscribers.find(s => s.username === '5946');
    expect(loaded).toMatchObject({ lastMac: 'AA:BB:CC:11:22:33', mac: '', usedBytes: 3072, usedSeconds: 65, onlineServerId: 1 });
    // The quick reading: the open session only, for this network only, and never a silent one.
    expect(await loadLiveSessions(1)).toEqual([
      { id: 1, sessions: [expect.objectContaining({ serverId: 1, mac: 'AA:BB:CC:11:22:33' })] },
    ]);
    expect(await loadLiveSessions(999)).toEqual([]);
    await r`update radacct set acctstarttime = now() - interval '2 hours' where acctuniqueid = 'usage-u'`;
    expect(await loadLiveSessions(1)).toEqual([]);
    await r`update radacct set acctstarttime = now() - interval '30 seconds' where acctuniqueid = 'usage-u'`;
    expect(await r`select 1 from radcheck where username='5946' and attribute='Calling-Station-Id'`).toHaveLength(0);

    // One router left: a plain row again, and the unused group is removed.
    await p`update servers set state = 'stopped' where id = 2`;
    expect(await syncRadius(1)).toBe(true);
    expect(await nas()).toEqual([
      { username: "5946", op: "==", value: "10.143.11.2" },
      { username: "5947", op: "==", value: "10.143.11.2" },
    ]);
    expect(await r`select 1 from radusergroup`).toEqual([]);
    expect(await group()).toEqual([]);
    await p`update servers set state = 'accepted' where id = 2`;
    expect(await syncRadius(1)).toBe(true);
  });
});
