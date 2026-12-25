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
const admin: User = { role: "admin", username: "tester" };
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
  await Promise.all(clients.map((c) => c.end()));
});

const account = (managerId: number, packageId: number, username: string) => ({
  id: null,
  managerId,
  packageId,
  serverId: null,
  service: "any" as const,
  username,
  password: "pw12",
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
/** One closed session of ten minutes, as FreeRADIUS records it (the trigger stamps the first login). */
const session = (username: string, daysAgo = 0) => r`
  insert into radacct (acctuniqueid, username, acctstarttime, acctstoptime, acctsessiontime, acctinputoctets, acctoutputoctets)
  values (${`${username}-${daysAgo}-${Math.random()}`}, ${username},
          now() - make_interval(days => ${daysAgo}) - interval '20 minutes',
          now() - make_interval(days => ${daysAgo}) - interval '10 minutes', 600, 1000, 2000)`;
const history = async (username: string) => {
  const [acct] = await r<{ n: number }[]>`select count(*)::int as n from radacct where username = ${username}`;
  const first = await r<{ started: boolean }[]>`
    select started_at is not null as started from karty_first_use where username = ${username}`;
  const [check] = await r<{ n: number }[]>`select count(*)::int as n from radcheck where username = ${username}`;
  return { sessions: acct?.n ?? 0, firstUse: first.length, started: first[0]?.started ?? false, radcheck: check?.n ?? 0 };
};
const idOf = async (username: string) =>
  (await p<{ id: number }[]>`select id::int as id from subscribers where username = ${username}`)[0]?.id ?? 0;

describe.skipIf(!enabled)("deleting accounts, same-name protection, network backup, log and cleaner on PostgreSQL", () => {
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
      // Package 1x: one hour of connection time; package 2x: unlimited time.
      await p`insert into packages(id,manager_id,name,valid_minutes,time_minutes,price)
              values (${id * 10}, ${id}, 'hour', 1440, 60, 1), (${id * 10 + 1}, ${id}, 'open', 1440, 0, 1)`;
    }
    await p`select setval(pg_get_serial_sequence('packages','id'), 100)`;
    const { db, radiusDb } = await import("@/lib/db.server");
    clients.push(db(), radiusDb());
  });

  it("deleting a subscriber removes his sessions and first login when the network keeps the option on", async () => {
    const { saveSubscriber, deleteSubscribers } = await import("@/lib/subscribers.server");
    state.user = admin;
    expect(await saveSubscriber(account(1, 10, "user1"))).toEqual({ ok: true });
    await session("user1");
    expect(await history("user1")).toMatchObject({ sessions: 1, firstUse: 1, started: true });
    expect(await deleteSubscribers([await idOf("user1")])).toEqual({ ok: true });
    expect(await history("user1")).toEqual({ sessions: 0, firstUse: 0, started: false, radcheck: 0 });
  });

  it("with the option off the history stays, yet a new account with the same name starts from zero", async () => {
    const { saveSubscriber, deleteSubscribers, loadNetworkData } = await import("@/lib/subscribers.server");
    state.user = admin;
    await p`update managers set purge_history = false where id = 1`;
    expect(await saveSubscriber(account(1, 10, "user2"))).toEqual({ ok: true });
    await session("user2");
    expect(await deleteSubscribers([await idOf("user2")])).toEqual({ ok: true });
    // Kept on purpose: the account is gone from RADIUS but its sessions remain.
    expect(await history("user2")).toMatchObject({ sessions: 1, radcheck: 0 });
    // The same name, now in another network.
    expect(await saveSubscriber(account(2, 20, "user2"))).toEqual({ ok: true });
    const after = await history("user2");
    expect(after.sessions).toBe(0);
    expect(after).toMatchObject({ firstUse: 1, started: false });
    expect(after.radcheck).toBeGreaterThan(0);
    const fresh = (await loadNetworkData(2, true)).subscribers.find((s) => s.username === "user2");
    expect(fresh).toMatchObject({ usedSeconds: 0, usedBytes: 0, startedAt: null, firstUsedAt: null });
    await p`update managers set purge_history = true where id = 1`;
  });

  it("a deleted batch takes its cards' history, and new cards never inherit an old name's usage", async () => {
    const { createBatch, deleteBatch } = await import("@/lib/subscribers.server");
    state.user = admin;
    const made = await createBatch({
      managerId: 1,
      name: "دفعة اختبار",
      packageId: 10,
      serverId: null,
      service: "hotspot",
      price: 1,
      sessions: 1,
      count: 3,
      prefix: "",
      userLength: 6,
      passLength: 3,
      charset: "digits",
      samePassword: false,
      fixedPassword: "",
      lockMac: false,
      firstUse: true,
      expiresAt: "2027-01-01",
    });
    expect(made).toEqual({ ok: true });
    const cards = await p<{ username: string; batch_id: number }[]>`
      select username, batch_id::int as batch_id from subscribers where batch_id is not null`;
    expect(cards).toHaveLength(3);
    for (const card of cards) await session(card.username);
    expect(await deleteBatch(cards[0]?.batch_id ?? 0)).toEqual({ ok: true });
    for (const card of cards) {
      expect(await history(card.username)).toEqual({ sessions: 0, firstUse: 0, started: false, radcheck: 0 });
    }
  });

  it("a network restores its own backup without touching another network, and never takes its usernames", async () => {
    const { saveSubscriber } = await import("@/lib/subscribers.server");
    const { exportNetworkBackup, restoreNetworkBackup } = await import("@/lib/network-backup.server");
    state.user = admin;
    expect(await saveSubscriber(account(1, 10, "keepme"))).toEqual({ ok: true });
    expect(await exportNetworkBackup()).toMatchObject({ ok: false });
    state.user = owner(1);
    const exported = await exportNetworkBackup();
    if (!exported.ok) throw new Error(exported.error);
    const file = JSON.parse(exported.json) as { kind: string; tables: Record<string, { username?: string }[]> };
    expect(file.kind).toBe("network");
    expect(file.tables["subscribers"]?.map((s) => s.username)).toEqual(["keepme"]);
    // After the backup: one more account that the restore must remove, also from RADIUS.
    state.user = admin;
    expect(await saveSubscriber(account(1, 10, "later1"))).toEqual({ ok: true });
    const others = await p`select id, username, package_id from subscribers where manager_id = 2 order by id`;
    state.user = owner(1);
    expect(await restoreNetworkBackup(file, "restore")).toMatchObject({ ok: false });
    expect(await restoreNetworkBackup(file, "RESTORE")).toEqual({ ok: true });
    const mine = await p<{ username: string }[]>`select username from subscribers where manager_id = 1`;
    expect(mine.map((m) => m.username)).toEqual(["keepme"]);
    expect((await history("later1")).radcheck).toBe(0);
    expect((await history("keepme")).radcheck).toBeGreaterThan(0);
    expect(await p`select id, username, package_id from subscribers where manager_id = 2 order by id`).toEqual(others);
    expect(await p`select 1 from packages where manager_id = 1`).toHaveLength(2);
    // The other network now takes a name the file holds: the whole restore is refused.
    state.user = admin;
    await p`delete from subscribers where username = 'keepme'`;
    expect(await saveSubscriber(account(2, 20, "keepme"))).toEqual({ ok: true });
    state.user = owner(1);
    const refused = await restoreNetworkBackup(file, "RESTORE");
    expect(refused.ok).toBe(false);
    expect(await p`select 1 from subscribers where manager_id = 2 and username = 'keepme'`).toHaveLength(1);
    expect(await p`select 1 from subscribers where manager_id = 1`).toHaveLength(0);
  });

  it("each network reads only its own activity, without the administration's username", async () => {
    const { readNetworkLog } = await import("@/lib/platform.server");
    state.user = owner(1);
    const first = await readNetworkLog();
    state.user = owner(2);
    const second = await readNetworkLog();
    if (!first.ok || !second.ok) throw new Error("log not readable");
    expect(first.entries.length).toBeGreaterThan(0);
    expect(first.entries.some((e) => e.action === "batch_created" && e.target.includes("دفعة اختبار"))).toBe(true);
    expect(first.entries.some((e) => e.action === "network_backup_restored")).toBe(true);
    expect(second.entries.some((e) => e.action === "batch_created" || e.action.startsWith("network_backup"))).toBe(false);
    expect(second.entries.every((e) => e.actor !== "tester")).toBe(true);
    expect(first.entries.some((e) => e.actor === "إدارة المنصة")).toBe(true);
    state.user = admin;
    expect((await readNetworkLog()).ok).toBe(false);
  });

  it("the cleaner is for the administration only and removes only what is safe to remove", async () => {
    const { saveSubscriber } = await import("@/lib/subscribers.server");
    const { cleanTables } = await import("@/lib/cleaner.server");
    state.user = owner(1);
    expect((await cleanTables("leftovers", 7)).ok).toBe(false);
    state.user = admin;
    expect((await cleanTables("log", 3)).ok).toBe(false);
    // Leftovers: rows of a name no account has.
    await session("ghost1");
    await r`insert into radcheck (username, attribute, op, value) values ('ghost1', 'Cleartext-Password', ':=', 'x')`;
    const leftovers = await cleanTables("leftovers", 7);
    expect(leftovers).toMatchObject({ ok: true });
    expect(await history("ghost1")).toEqual({ sessions: 0, firstUse: 0, started: false, radcheck: 0 });
    expect((await history("keepme")).radcheck).toBeGreaterThan(0);
    // Old sessions: a time-limited account keeps them, an unlimited one that already started loses them.
    expect(await saveSubscriber(account(2, 20, "timed1"))).toEqual({ ok: true });
    expect(await saveSubscriber(account(2, 21, "open1"))).toEqual({ ok: true });
    for (const name of ["timed1", "open1"]) {
      await session(name, 40);
      await session(name, 1);
    }
    const { loadNetworkData } = await import("@/lib/subscribers.server");
    await loadNetworkData(2, true);
    const cleaned = await cleanTables("sessions", 30);
    expect(cleaned).toEqual({ ok: true, deleted: 1 });
    expect((await history("timed1")).sessions).toBe(2);
    expect((await history("open1")).sessions).toBe(1);
    // Old log rows.
    await p`insert into audit_log (at, actor, action, target) values (now() - interval '200 days', 'x', 'login', 'old')`;
    expect(await cleanTables("log", 90)).toEqual({ ok: true, deleted: 1 });
  });

  it("every network gets one licence number that never changes", async () => {
    const { createManager, loadData } = await import("@/lib/platform.server");
    state.user = admin;
    expect(
      await createManager({
        id: 3,
        name: "ثالث",
        username: "owner3",
        network: "شبكة 3",
        subdomain: "net3",
        planId: "test",
        expiresAt: "2027-06-01",
        password: "long-password-1",
      }),
    ).toEqual({ ok: true });
    const read = async () => (await loadData(admin))?.managers.find((m) => m.id === 3)?.licenseNo;
    const number = await read();
    expect(number).toMatch(/^KRT-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(await read()).toBe(number);
    const all = (await loadData(admin))?.managers.map((m) => m.licenseNo) ?? [];
    expect(new Set(all).size).toBe(all.length);
  });
});
