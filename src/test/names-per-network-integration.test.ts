// Optional integration against two isolated PostgreSQL test databases; never a production DB.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

type User =
  | { role: "admin"; username: string }
  | { role: "manager"; username: string; managerId: number; subdomain: string };
const state = vi.hoisted(() => ({ user: { role: "admin", username: "tester" } as User }));
vi.mock("@/lib/auth.server", () => ({ readUser: async () => state.user }));
vi.mock("@/lib/routers.server", () => ({
  syncRouter: async () => ({ ok: true, output: "" }),
  controlTunnel: async () => {},
  routerReading: async (s: unknown) => s,
  disconnectSession: async () => true,
}));
const enabled = Boolean(
  process.env["KARTY_TEST_PLATFORM_URL"] && process.env["KARTY_TEST_RADIUS_URL"],
);
const owner = (managerId: number): User => ({
  role: "manager",
  username: `owner${managerId}`,
  managerId,
  subdomain: `net${managerId}`,
});
const clients: postgres.Sql[] = [];
let p: postgres.Sql;
let r: postgres.Sql;
afterAll(async () => {
  if (r) await r`truncate karty_meta, karty_nas`;
  await Promise.all(clients.map((c) => c.end()));
});

const account = (managerId: number, username: string, password: string) => ({
  id: null,
  managerId,
  packageId: managerId * 10,
  serverId: null,
  service: "any" as const,
  username,
  password,
  firstName: "مشترك",
  lastName: "",
  sessions: 1,
  mac: "",
  expiresAt: "2027-01-01",
  suspended: false,
  mobile: "",
  address: "",
  notes: "",
  staticIp: "",
});
const names = async (table: "radcheck" | "radacct" | "karty_first_use") =>
  (await r<{ username: string }[]>`select distinct username from ${r(table)} order by 1`).map((x) => x.username);
const passwordOf = async (name: string) =>
  (await r<{ value: string }[]>`
    select value from radcheck where username = ${name} and attribute = 'Cleartext-Password'`)[0]?.value;

describe.skipIf(!enabled)("usernames per network on PostgreSQL", () => {
  beforeAll(async () => {
    process.env["PLATFORM_DATABASE_URL"] = process.env["KARTY_TEST_PLATFORM_URL"] ?? "";
    process.env["RADIUS_DATABASE_URL"] = process.env["KARTY_TEST_RADIUS_URL"] ?? "";
    p = postgres(process.env["PLATFORM_DATABASE_URL"], { onnotice: () => {} });
    r = postgres(process.env["RADIUS_DATABASE_URL"], { onnotice: () => {} });
    clients.push(p, r);
    await p`truncate subscribers, card_batches, packages, card_designs, managers, servers, plans, audit_log cascade`;
    await r`truncate radcheck, radreply, radacct, radusergroup, radgroupcheck, karty_first_use, karty_meta, karty_nas`;
    await p`insert into plans(id,name) values ('test','test')`;
    for (const id of [1, 2]) {
      await p`insert into managers(id,name,username,network,subdomain,plan_id,expires_at)
              values (${id}, ${`net ${id}`}, ${`owner${id}`}, ${`شبكة ${id}`}, ${`net${id}`}, 'test', '2027-06-01')`;
      await p`insert into servers(id,manager_id,name,tunnel_ip,routeros,tunnel,api_port,state)
              values (${id}, ${id}, ${`router-${id}`}, ${`10.143.11.${id + 1}`}, 'v7', 'l2tp', 29434, 'accepted')`;
      await p`insert into packages(id,manager_id,name,valid_minutes,time_minutes,price)
              values (${id * 10}, ${id}, 'open', 1440, 0, 1)`;
    }
    const { db, radiusDb } = await import("@/lib/db.server");
    clients.push(db(), radiusDb());
  });

  it("before FreeRADIUS tells networks apart, a name another network holds is refused", async () => {
    const { saveSubscriber, namesScoped } = await import("@/lib/subscribers.server");
    expect(await namesScoped()).toBe(false);
    state.user = owner(1);
    expect(await saveSubscriber(account(1, "same1", "pw11"))).toEqual({ ok: true });
    expect(await saveSubscriber(account(1, "only1", "pw11"))).toEqual({ ok: true });
    state.user = owner(2);
    const refused = await saveSubscriber(account(2, "same1", "pw22"));
    expect(refused).toMatchObject({ ok: false });
    expect(await names("radcheck")).toEqual(["only1", "same1"]);
    // A session and its first login under the old, bare name.
    await r`insert into radacct (acctuniqueid, username, nasipaddress, acctstarttime, acctstoptime, acctsessiontime, acctinputoctets, acctoutputoctets)
            values ('old-1', 'same1', '10.143.11.2', now() - interval '20 minutes', now() - interval '10 minutes', 600, 1000, 2000)`;
  });

  it("once FreeRADIUS is ready every existing account moves under its own network, history included", async () => {
    const { loadNetworkData, namesScoped } = await import("@/lib/subscribers.server");
    await r`insert into karty_meta (name, value) values ('radius', 'scoped')`;
    // The last look was a moment ago; the next one is due after a few seconds.
    const later = Date.now() + 10_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    expect(await namesScoped()).toBe(true);
    clock.mockRestore();
    expect(await names("radcheck")).toEqual(["1/only1", "1/same1"]);
    expect(await names("radacct")).toEqual(["1/same1"]);
    expect(await names("karty_first_use")).toEqual(["1/only1", "1/same1"]);
    expect(await r`select nasip, scope from karty_nas order by nasip`).toEqual([
      { nasip: "10.143.11.2", scope: "1" },
      { nasip: "10.143.11.3", scope: "2" },
    ]);
    state.user = owner(1);
    const mine = (await loadNetworkData(1, true)).subscribers.find((s) => s.username === "same1");
    expect(mine).toMatchObject({ usedSeconds: 600, usedBytes: 3000 });
    expect(mine?.startedAt).not.toBeNull();
  });

  it("two networks then hold the same username as two separate accounts", async () => {
    const { saveSubscriber, loadNetworkData, deleteSubscribers, lookupUsage } = await import(
      "@/lib/subscribers.server"
    );
    state.user = owner(2);
    expect(await saveSubscriber(account(2, "same1", "pw22"))).toEqual({ ok: true });
    expect(await passwordOf("1/same1")).toBe("pw11");
    expect(await passwordOf("2/same1")).toBe("pw22");
    // The other network's time and first login are not this account's.
    const theirs = (await loadNetworkData(2, true)).subscribers.find((s) => s.username === "same1");
    expect(theirs).toMatchObject({ usedSeconds: 0, usedBytes: 0, startedAt: null });
    // The public usage page finds the account by its own password.
    expect(await lookupUsage("same1", "pw11")).toMatchObject({ ok: true, usedBytes: 3000 });
    expect(await lookupUsage("same1", "pw22")).toMatchObject({ ok: true, usedBytes: 0 });
    expect(await lookupUsage("same1", "nope")).toMatchObject({ ok: false });
    // One network never holds a name twice.
    expect(await saveSubscriber(account(2, "same1", "pw33"))).toMatchObject({ ok: false });
    // Deleting it in one network leaves the other network's account and history alone.
    expect(await deleteSubscribers([theirs?.id ?? 0])).toEqual({ ok: true });
    expect(await names("radcheck")).toEqual(["1/only1", "1/same1"]);
    expect(await names("radacct")).toEqual(["1/same1"]);
  });

  it("a batch draws names that only its own network must not hold", async () => {
    const { createBatch } = await import("@/lib/subscribers.server");
    state.user = owner(2);
    const result = await createBatch({
      managerId: 2,
      name: "دفعة",
      packageId: 20,
      serverId: null,
      service: "hotspot",
      price: 1,
      sessions: 1,
      count: 5,
      prefix: "",
      userLength: 6,
      passLength: 3,
      charset: "digits",
      samePassword: true,
      fixedPassword: "",
      lockMac: false,
      firstUse: true,
      expiresAt: "2027-01-01",
    } as never);
    expect(result).toEqual({ ok: true });
    const cards = await r<{ username: string }[]>`
      select distinct username from radcheck where username like '2/%'`;
    expect(cards).toHaveLength(5);
  });

  it("a network's activity log keeps its latest 20 operations and never another network's", async () => {
    const { readNetworkLog } = await import("@/lib/platform.server");
    await p`delete from audit_log`;
    for (let i = 1; i <= 25; i += 1) {
      await p`insert into audit_log (actor, action, target, details)
              values ('owner1', 'package_saved', '1', ${p.json({ note: `p${i}` })})`;
    }
    for (let i = 1; i <= 5; i += 1) {
      await p`insert into audit_log (actor, action, target) values ('owner2', 'package_saved', '2')`;
    }
    await p`insert into audit_log (actor, action, target) values ('admin', 'server_synced', '1')`;
    state.user = owner(1);
    const log = await readNetworkLog();
    expect(log.ok && log.entries).toHaveLength(20);
    expect(log.ok && log.entries[0]?.target).toBe("p25");
    expect(log.ok && log.entries[19]?.target).toBe("p6");
    const left = await p<{ target: string; action: string; n: number }[]>`
      select target, action, count(*)::int as n from audit_log group by 1, 2 order by 1, 2`;
    expect([...left]).toEqual([
      { target: "1", action: "package_saved", n: 20 },
      { target: "1", action: "server_synced", n: 1 },
      { target: "2", action: "package_saved", n: 5 },
    ]);
  });
});
