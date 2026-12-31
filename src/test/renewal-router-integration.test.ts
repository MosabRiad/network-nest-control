import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { radiusExpiration, sessionTimeoutRequest } from "@/components/dashboard/rules";

const state = vi.hoisted(() => ({
  user: { role: "admin", username: "tester" } as { role: string; username: string; managerId?: number },
  coa: vi.fn(async (..._args: unknown[]) => true),
  disconnect: vi.fn(async (..._args: unknown[]) => true),
}));
vi.mock("@/lib/auth.server", () => ({ readUser: async () => state.user }));
vi.mock("@/lib/routers.server", () => ({ updateSessionTimeout: state.coa, disconnectSession: state.disconnect }));
const enabled = Boolean(process.env["KARTY_TEST_PLATFORM_URL"] && process.env["KARTY_TEST_RADIUS_URL"]);
const clients: postgres.Sql[] = [];
afterAll(async () => { await Promise.all(clients.map((c) => c.end())); });

describe("live renewal packet", () => {
  it("targets the same device and sends positive remaining seconds", () => {
    expect(sessionTimeoutRequest({ username: "card1", sessionId: "s1", ip: "192.168.1.10" }, 7200)).toBe(
      'User-Name = "card1"\nAcct-Session-Id = "s1"\nFramed-IP-Address = 192.168.1.10\nSession-Timeout = 7200');
    expect(() => sessionTimeoutRequest({ username: "card1", sessionId: "s1", ip: null }, 0)).toThrow();
  });
});

describe.skipIf(!enabled)("renewal reaches authoritative RADIUS and every live device", () => {
  let p: postgres.Sql;
  let r: postgres.Sql;
  let started: string;
  let oldEnd: string;
  const nextEnd = "2027-01-05T11:15:33";
  beforeEach(async () => {
    state.user = { role: "admin", username: "tester" };
    state.coa.mockReset().mockResolvedValue(true);
    state.disconnect.mockReset().mockResolvedValue(true);
    process.env["PLATFORM_DATABASE_URL"] = process.env["KARTY_TEST_PLATFORM_URL"] ?? "";
    process.env["RADIUS_DATABASE_URL"] = process.env["KARTY_TEST_RADIUS_URL"] ?? "";
    if (!p) {
      p = postgres(process.env["PLATFORM_DATABASE_URL"], { onnotice: () => {} });
      r = postgres(process.env["RADIUS_DATABASE_URL"], { onnotice: () => {} });
      const pools = await import("@/lib/db.server");
      clients.push(p, r, pools.db(), pools.radiusDb());
    }
    await p`truncate subscribers, packages, managers, servers, server_credentials, plans, audit_log, settings cascade`;
    await r`truncate radcheck, radreply, radacct, radusergroup, radgroupcheck, karty_first_use, karty_meta, karty_nas`;
    await r`insert into karty_meta(name,value) values ('radius','scoped'),('names','scoped')`;
    await p`insert into plans(id,name) values ('test','test')`;
    await p`insert into managers(id,name,username,network,subdomain,plan_id,expires_at) values
      (1,'test','tester','test','testnet','test','2027-02-01'),(2,'other','other','other','othernet','test','2027-02-01')`;
    await p`insert into servers(id,manager_id,name,tunnel_ip,routeros,tunnel,api_port,state) values
      (1,1,'a','10.143.11.2','v7','l2tp',29434,'accepted'),(2,1,'b','10.143.11.3','v7','l2tp',29435,'accepted'),
      (3,2,'c','10.143.12.2','v7','l2tp',29436,'accepted')`;
    await p`insert into server_credentials(server_id,vpn_user,vpn_password,radius_secret,api_user,api_password) values
      (1,'a','pw','secret-a','api','pw'),(2,'b','pw','secret-b','api','pw'),(3,'c','pw','secret-c','api','pw')`;
    await p`insert into packages(id,manager_id,name,valid_minutes,time_minutes,price) values
      (1,1,'hour',60,0,1),(2,2,'other',60,0,1)`;
    await p`insert into subscribers(id,manager_id,package_id,username,password,first_name,expires_at,first_use,service) values
      (1,1,1,'card1','pass1','card','2027-02-01',true,'hotspot'),(2,2,2,'card1','pass1','other','2027-02-01',true,'hotspot')`;
    const { syncRadius } = await import("@/lib/subscribers.server");
    expect(await syncRadius(1)).toBe(true);
    expect(await syncRadius(2)).toBe(true);
    const login = Math.floor(Date.now() / 1000) * 1000 - 120_000;
    started = new Date(login).toISOString().slice(0, 19);
    oldEnd = new Date(login + 3_600_000).toISOString().slice(0, 19);
    await r`insert into radacct(acctsessionid,acctuniqueid,username,acctstarttime,nasipaddress,framedipaddress,acctsessiontime) values
      ('s1','u1','1/card1',${new Date(login)},'10.143.11.2','192.168.1.10',120),
      ('s2','u2','1/card1',${new Date(login)},'10.143.11.3','192.168.1.11',120),
      ('s3','u3','2/card1',${new Date(login)},'10.143.12.2','192.168.2.10',120)`;
    expect(await syncRadius(1)).toBe(true);
  });
  async function assertEnd(end: string) {
    expect((await p`select started_at,expires_at from subscribers where id=1`)[0]).toMatchObject({ started_at: started, expires_at: end });
    expect((await r`select to_char(started_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS') as start,
      to_char(ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS') as ending from karty_first_use where username='1/card1'`)[0])
      .toEqual({ start: started, ending: end });
    expect(await r`select value from radcheck where username='1/card1' and attribute='Expiration'`)
      .toEqual([{ value: radiusExpiration(end, -new Date().getTimezoneOffset()) }]);
  }
  it("renews both live devices, preserves first login and leaves the other network alone", async () => {
    const { patchSubscribers, syncRadius } = await import("@/lib/subscribers.server");
    expect(await patchSubscribers([1], { expiresAt: nextEnd })).toEqual({ ok: true });
    await assertEnd(nextEnd);
    expect(state.coa).toHaveBeenCalledTimes(2);
    expect(state.coa.mock.calls.map((args) => args[0]).sort()).toEqual(['10.143.11.2','10.143.11.3']);
    const packet = state.coa.mock.calls[0];
    expect(packet?.[3]).toMatchObject({ username: 'card1' });
    expect(Number(packet?.[4])).toBeGreaterThan(3600);
    expect(state.disconnect).not.toHaveBeenCalled();
    expect((await r`select to_char(ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS') as ending from karty_first_use where username='2/card1'`)[0]?.['ending']).toBe(oldEnd);
    await p`update packages set valid_minutes=120 where id=1`;
    expect(await syncRadius(1)).toBe(true);
    await assertEnd(nextEnd);
  });
  it("the full edit form also changes the authoritative end", async () => {
    const { saveSubscriber } = await import("@/lib/subscribers.server");
    expect(await saveSubscriber({ id:1,managerId:1,packageId:1,serverId:null,service:'hotspot',username:'card1',password:'pass1',
      firstName:'card',lastName:'',sessions:2,mac:'',expiresAt:nextEnd,suspended:false,mobile:'',address:'',notes:'',staticIp:'' })).toEqual({ok:true});
    await assertEnd(nextEnd);
    expect(state.coa).toHaveBeenCalledTimes(2);
  });
  it("caps renewal at the network end and mirrors that exact end to the panel", async () => {
    const { patchSubscribers } = await import("@/lib/subscribers.server");
    expect(await patchSubscribers([1], { expiresAt:'2027-03-01T00:00:00' })).toEqual({ok:true});
    await assertEnd('2027-02-02T00:00:00');
  });
  it("shortening expiry to the past disconnects, never sends an unlimited zero timeout", async () => {
    const { patchSubscribers } = await import("@/lib/subscribers.server");
    expect(await patchSubscribers([1], {expiresAt:'2026-12-01T00:00:00'})).toEqual({ok:true});
    await assertEnd('2026-12-01T00:00:00');
    expect(state.coa).not.toHaveBeenCalled();
    expect(state.disconnect).toHaveBeenCalledTimes(2);
  });
  it("reports partial live delivery failure without undoing the saved expiry", async () => {
    state.coa.mockResolvedValueOnce(false);
    const { patchSubscribers } = await import("@/lib/subscribers.server");
    expect((await patchSubscribers([1], {expiresAt:nextEnd})).ok).toBe(false);
    await assertEnd(nextEnd);
    expect(state.coa).toHaveBeenCalledTimes(2);
  });
  it("does not pretend a missing router secret confirmed the extension", async () => {
    await p`delete from server_credentials where server_id=2`;
    const { patchSubscribers } = await import("@/lib/subscribers.server");
    expect((await patchSubscribers([1], {expiresAt:nextEnd})).ok).toBe(false);
  });
  it("does not activate an unused account when editing its end", async () => {
    await r`delete from radacct where username='1/card1'`;
    await r`update karty_first_use set started_at=null,ends_at=null where username='1/card1'`;
    await p`update subscribers set started_at=null where id=1`;
    const { patchSubscribers } = await import("@/lib/subscribers.server");
    expect(await patchSubscribers([1], {expiresAt:nextEnd})).toEqual({ok:true});
    expect((await r`select started_at,ends_at from karty_first_use where username='1/card1'`)[0]).toEqual({started_at:null,ends_at:null});
    expect(state.coa).not.toHaveBeenCalled();
  });
  it("rejects changes to another network and invalid dates", async () => {
    const { patchSubscribers } = await import("@/lib/subscribers.server");
    state.user = {role:'manager',username:'other',managerId:2};
    expect((await patchSubscribers([1], {expiresAt:nextEnd})).ok).toBe(false);
    state.user = {role:'admin',username:'tester'};
    expect((await patchSubscribers([1], {expiresAt:'bad'})).ok).toBe(false);
    expect(state.coa).not.toHaveBeenCalled();
  });
});