import { randomInt } from "node:crypto";
import {
  CARD_CLEANUP_MS,
  accountLeft,
  MAX_IMPORT,
  NOT_IN_PLAN,
  UPKEEP_MS,
  due,
  allowedRouterIps,
  batchError,
  canAddSubscriber,
  cardUsed,
  expiryMs,
  generateCards,
  isExpiry,
  isoNow,
  isoToday,
  cardsToDelete,
  normalizeMac,
  sessionStale,
  usedUp,
  packageError,
  packageActivation,
  pendingValidity,
  planAllows,
  bareName,
  radiusName,
  radiusRows,
  routerGroup,
  ROUTER_GROUP_PREFIX,
  speedLabel,
  subscriberError,
  subscriberState,
  type BatchInput,
  type CardBatch,
  type ImportedAccount,
  type LiveReading,
  type Manager,
  type OpenSession,
  type Package,
  type Plan,
  type PlanPermission,
  type ServerState,
  type ServiceType,
  type SessionUser,
  type Subscriber,
} from "@/components/dashboard/rules";
import { readUser } from "./auth.server";
import { db, hasRadius, radiusDb } from "./db.server";
import type { DisconnectResult, ImportResult, SaveResult, UsageResult } from "./platform.types";
import { disconnectSession, updateSessionTimeout } from "./routers.server";

type PackageRow = {
  id: number;
  manager_id: number;
  name: string;
  down_mbps: number;
  up_mbps: number;
  valid_minutes: number;
  time_minutes: number;
  server_id: number | null;
  idle_minutes: number;
  price: string;
};
type BatchRow = {
  id: number;
  manager_id: number;
  name: string;
  package_id: number;
  price: string;
  created_at: string;
};
type SubscriberRow = {
  id: number;
  manager_id: number;
  package_id: number;
  server_id: number | null;
  service: ServiceType;
  username: string;
  password: string;
  first_name: string;
  last_name: string;
  sessions: number;
  mac: string;
  expires_at: string;
  suspended: boolean;
  mobile: string;
  address: string;
  notes: string;
  static_ip: string;
  created_at: string;
  batch_id: number | null;
  lock_mac: boolean;
  first_use: boolean;
  started_at: string | null;
};
type RouterRow = { id: number; ip: string; state: "accepted" | "pending" | "stopped" };

const toPackage = (row: PackageRow): Package => ({
  id: row.id,
  managerId: row.manager_id,
  name: row.name,
  downMbps: row.down_mbps,
  upMbps: row.up_mbps,
  validMinutes: row.valid_minutes,
  timeMinutes: row.time_minutes,
  serverId: row.server_id,
  idleMinutes: row.idle_minutes,
  price: Number(row.price),
});

const toBatch = (row: BatchRow): CardBatch => ({
  id: row.id,
  managerId: row.manager_id,
  name: row.name,
  packageId: row.package_id,
  price: Number(row.price),
  createdAt: row.created_at,
});

const PACKAGE_COLUMNS = `id::int as id, manager_id::int as manager_id, name,
  down_mbps::float8 as down_mbps, up_mbps::float8 as up_mbps,
  valid_minutes, time_minutes, server_id::int as server_id, idle_minutes, price::text as price`;

const SUBSCRIBER_COLUMNS = `s.id::int as id, s.manager_id::int as manager_id,
  s.package_id::int as package_id, s.server_id::int as server_id, s.service, s.username,
  s.password, s.first_name, s.last_name, s.sessions, s.mac, s.expires_at, s.suspended, s.mobile,
  s.address, s.notes, s.static_ip, to_char(s.created_at, 'YYYY-MM-DD') as created_at,
  s.batch_id::int as batch_id, s.lock_mac, s.first_use, s.started_at`;

/** The zone FreeRADIUS on this machine reads dates in, by name, for the first-login trigger. */
const serverZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** Minutes this server's clock is ahead of UTC; FreeRADIUS on the same machine reads dates in it. */
const serverOffset = (ms: number) => -new Date(ms).getTimezoneOffset();

const toSubscriber = (row: SubscriberRow): Subscriber => ({
  id: row.id,
  managerId: row.manager_id,
  packageId: row.package_id,
  serverId: row.server_id,
  service: row.service,
  username: row.username,
  password: row.password,
  firstName: row.first_name,
  lastName: row.last_name,
  sessions: row.sessions,
  mac: row.mac,
  expiresAt: row.expires_at,
  suspended: row.suspended,
  mobile: row.mobile,
  address: row.address,
  notes: row.notes,
  staticIp: row.static_ip,
  createdAt: row.created_at,
  batchId: row.batch_id,
  lockMac: row.lock_mac,
  firstUse: row.first_use,
  startedAt: row.started_at,
  onlineServerId: null,
  ip: null,
  usedBytes: 0,
  usedSeconds: 0,
  firstUsedAt: null,
});

let scopedNames = false;
let namesCheckedAt = 0;

/**
 * True once FreeRADIUS on this server tells networks apart (karty-radius-setup) and the panel
 * has renamed every account to "<network>/<username>" in radius_db. Until then an account keeps
 * its bare username there and a username stays unique across the whole platform.
 */
export async function namesScoped(): Promise<boolean> {
  if (scopedNames) return true;
  if (!hasRadius() || Date.now() - namesCheckedAt < 5000) return false;
  namesCheckedAt = Date.now();
  try {
    const radius = radiusDb();
    const found = await radius<{ ok: boolean }[]>`
      select to_regclass('public.karty_meta') is not null
         and to_regclass('public.karty_nas') is not null as ok`;
    if (found[0]?.ok !== true) return false;
    const notes = await radius<{ name: string }[]>`
      select name from karty_meta where value = 'scoped'`;
    if (notes.some((n) => n.name === "names")) return (scopedNames = true);
    if (!notes.some((n) => n.name === "radius")) return false;
    await scopeNames();
    return scopedNames;
  } catch (error) {
    console.error("usernames per network could not be switched on", error);
    return false;
  }
}

/**
 * Once: every account's rows in radius_db (checks, replies, groups, sessions, first login) take
 * the name "<network>/<username>" and the routers are listed for FreeRADIUS, in one transaction,
 * so no login falls between the old names and the new ones.
 */
async function scopeNames(): Promise<void> {
  const sql = db();
  const accounts = await sql<{ manager_id: number; username: string }[]>`
    select manager_id::int as manager_id, username from subscribers`;
  const routers = await networkRouters();
  const firstUse = await firstUseReady();
  await radiusDb().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(74260143)`;
    const done = await tx`select 1 from karty_meta where name = 'names' and value = 'scoped'`;
    if (done.length > 0) return;
    await tx`create temp table karty_rename (old text, new text) on commit drop`;
    for (const part of chunks(accounts, 5000)) {
      await tx`insert into karty_rename ${tx(
        part.map((a) => ({ old: a.username, new: radiusName(a.manager_id, a.username) })),
      )}`;
    }
    await tx`create index on karty_rename (old)`;
    for (const table of ["radcheck", "radreply", "radusergroup", "radacct"] as const) {
      await tx`update ${tx(table)} t set username = r.new from karty_rename r where t.username = r.old`;
    }
    if (firstUse) {
      await tx`update karty_first_use t set username = r.new from karty_rename r where t.username = r.old`;
    }
    await tx`delete from karty_nas`;
    if (routers.length > 0) await tx`insert into karty_nas ${tx(routers)}`;
    await tx`insert into karty_meta (name, value) values ('names', 'scoped')
             on conflict (name) do update set value = excluded.value`;
  });
  scopedNames = true;
  await sql`insert into audit_log (actor, action, target) values ('system', 'names_scoped', ${String(accounts.length)})`;
  // Anything saved while the names were changing is written again under its new name.
  const managers = await sql<{ id: number }[]>`select id::int as id from managers`;
  for (const manager of managers) await syncRadius(manager.id);
}

/** Every router with its network, as FreeRADIUS reads them from karty_nas. */
async function networkRouters(): Promise<{ nasip: string; scope: string }[]> {
  const rows = await db()<{ nasip: string; scope: string }[]>`
    select host(tunnel_ip) as nasip, manager_id::text as scope from servers
    where manager_id is not null`;
  return [...rows];
}

/** FreeRADIUS's name of an account: (network, username) to the name in radius_db. */
export async function namer(): Promise<(managerId: number, username: string) => string> {
  return (await namesScoped()) ? radiusName : (_managerId, username) => username;
}

const routerState = (state: RouterRow["state"]): ServerState =>
  state === "stopped" ? "موقوف" : state === "pending" ? "بانتظار الربط" : "مقبول";

async function readSubscribers(scope: number | null, ids?: number[]): Promise<Subscriber[]> {
  const sql = db();
  const rows = await sql<SubscriberRow[]>`
    select ${sql.unsafe(SUBSCRIBER_COLUMNS)}
    from subscribers s
    where (${scope}::bigint is null or s.manager_id = ${scope})
      and (${ids ?? null}::bigint[] is null or s.id = any(${ids ?? null}::bigint[]))
    order by s.id desc`;
  return rows.map(toSubscriber);
}

/** Who is connected now and how much each subscriber used, as FreeRADIUS recorded it. */
async function addReadings(list: Subscriber[], scope: number | null): Promise<Subscriber[]> {
  if (!hasRadius() || list.length === 0) return list;
  try {
    const key = await namer();
    const names = list.map((s) => key(s.managerId, s.username));
    const radius = radiusDb();
    await closeLostSessions(names);
    const open = await radius<{ id: string; username: string; nas: string | null; ip: string | null; mac: string; started: string | null }[]>`
      select radacctid::text as id, username, host(nasipaddress) as nas, host(framedipaddress) as ip,
             coalesce(callingstationid, '') as mac,
             to_char(acctstarttime at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as started
      from radacct where acctstoptime is null and username = any(${names}) order by radacctid`;
    const used = await radius<
      { username: string; bytes: string; seconds: string; first: string | null; last: string | null }[]
    >`
      select username,
             sum(coalesce(acctinputoctets, 0) + coalesce(acctoutputoctets, 0))::text as bytes,
             sum(coalesce(acctsessiontime, 0))::text as seconds,
             to_char(min(acctstarttime) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as first,
             to_char(max(acctstarttime) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as last
      from radacct where username = any(${names}) group by username`;
    const devices = await radius<{ username: string; mac: string }[]>`
      select distinct on (username) username, callingstationid as mac from radacct
      where username = any(${names}) and coalesce(callingstationid, '') <> ''
      order by username, acctstarttime desc nulls last, radacctid desc`;
    const deviceOf = new Map(devices.map((d) => [d.username, normalizeMac(d.mac)]));
    const routers = await db()<{ id: number; ip: string }[]>`
      select id::int as id, host(tunnel_ip) as ip from servers
      where ${scope}::bigint is null or manager_id = ${scope}`;
    const routerByIp = new Map(routers.map((r) => [r.ip, r.id]));
    const session = new Map<string, NonNullable<(typeof open)[number]>[]>();
    for (const row of open) {
      if (row) session.set(row.username, [...(session.get(row.username) ?? []), row]);
    }
    const usage = new Map(used.map((u) => [u.username, u]));
    return list.map((s) => {
      const name = key(s.managerId, s.username);
      const sessions = session.get(name) ?? [];
      const now = sessions[0];
      const total = usage.get(name);
      return {
        ...s,
        onlineServerId: now ? (routerByIp.get(now.nas ?? "") ?? s.serverId ?? 0) : null,
        ip: now?.ip ?? null,
        liveSessions: sessions.map((r) => ({ id: r.id, serverId: routerByIp.get(r.nas ?? "") ?? s.serverId ?? 0,
          ip: r.ip, mac: normalizeMac(r.mac), startedAt: r.started })),
        lastMac: deviceOf.get(name) ?? "",
        usedBytes: Number(total?.bytes ?? 0),
        usedSeconds: Number(total?.seconds ?? 0),
        firstUsedAt: total?.first ?? null,
        lastLoginAt: total?.last ?? null,
      };
    });
  } catch (error) {
    // The panel still opens when radius_db is unreachable; readings stay empty.
    console.error("radius_db readings failed", error);
    return list;
  }
}

/**
 * Closes the open sessions of these accounts (FreeRADIUS names) whose router stopped reporting them, so a device
 * that left without a recorded stop is not shown as connected and does not hold its account's
 * place. The session ends at its last report.
 */
async function closeLostSessions(names: string[]): Promise<void> {
  const radius = radiusDb();
  const open = await radius<{ id: string; start: number; update: number | null }[]>`
    select radacctid::text as id, extract(epoch from acctstarttime)::float8 as start,
           extract(epoch from acctupdatetime)::float8 as update
    from radacct
    where acctstoptime is null and acctstarttime is not null and username = any(${names})`;
  const now = Date.now() / 1000;
  const lost = open.filter((o) => sessionStale(o, now)).map((o) => o.id);
  if (lost.length === 0) return;
  await radius`
    update radacct
    set acctstoptime = greatest(acctstarttime, coalesce(acctupdatetime, acctstarttime)),
        acctterminatecause = 'Lost-Carrier'
    where acctstoptime is null and radacctid = any(${lost}::bigint[])`;
}

/** When the repairs and the card cleanup last ran in this process, per network ("all" for the administration). */
const upkeepAt = new Map<string, number>();
const cleanupAt = new Map<string, number>();

/** The daily job: repairs and ended-card cleanup for every network, whoever has the panel open. */
export async function dailyUpkeep(): Promise<void> {
  await loadNetworkData(null, true);
}

/**
 * Who is connected now, and nothing else: the open sessions of the accounts this scope may
 * see. Read every few seconds, so it never touches the closed sessions or writes anything; a
 * session whose router went silent is left out here and closed by the next full load.
 */
export async function loadLiveSessions(scope: number | null): Promise<LiveReading[]> {
  if (!hasRadius()) return [];
  try {
    const scoped = await namesScoped();
    const key = await namer();
    const rows = await radiusDb()<
      { id: string; username: string; nas: string | null; ip: string | null; mac: string; started: string | null; start: number | null; update: number | null }[]
    >`
      select radacctid::text as id, username, host(nasipaddress) as nas, host(framedipaddress) as ip,
             coalesce(callingstationid, '') as mac,
             to_char(acctstarttime at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as started,
             extract(epoch from acctstarttime)::float8 as start,
             extract(epoch from acctupdatetime)::float8 as update
      from radacct where acctstoptime is null order by radacctid`;
    const now = Date.now() / 1000;
    const open = rows.filter((r) => r.start === null || !sessionStale({ start: r.start, update: r.update }, now));
    if (open.length === 0) return [];
    const names = [...new Set(open.map((r) => (scoped ? bareName(r.username) : r.username)))];
    const sql = db();
    const accounts = await sql<{ id: number; manager_id: number; username: string; server_id: number | null }[]>`
      select id::int as id, manager_id::int as manager_id, username, server_id::int as server_id
      from subscribers
      where (${scope}::bigint is null or manager_id = ${scope}) and username = any(${names})`;
    const routers = await sql<{ id: number; ip: string }[]>`
      select id::int as id, host(tunnel_ip) as ip from servers
      where ${scope}::bigint is null or manager_id = ${scope}`;
    const routerByIp = new Map(routers.map((r) => [r.ip, r.id]));
    return accounts.flatMap((a) => {
      const name = key(a.manager_id, a.username);
      const sessions = open
        .filter((r) => r.username === name)
        .map((r) => ({
          id: r.id,
          serverId: routerByIp.get(r.nas ?? "") ?? a.server_id ?? 0,
          ip: r.ip,
          mac: normalizeMac(r.mac),
          startedAt: r.started,
        }));
      return sessions.length > 0 ? [{ id: a.id, sessions }] : [];
    });
  } catch (error) {
    console.error("live sessions could not be read", error);
    return [];
  }
}

/** Packages and subscribers the account may see: one network for a manager. */
export async function loadNetworkData(
  scope: number | null,
  /** Run the repairs and the card cleanup now, whenever they last ran. */
  force = false,
): Promise<{ packages: Package[]; subscribers: Subscriber[]; batches: CardBatch[] }> {
  // First, so everything below reads FreeRADIUS by the names it holds now.
  await namesScoped();
  const now = Date.now();
  const key = String(scope ?? "all");
  // Repairs of accounts written by older versions: not needed on every refresh.
  if (force || due(upkeepAt.get(key) ?? 0, UPKEEP_MS, now)) {
    upkeepAt.set(key, now);
    await healRouterChecks();
    await convertPackageAccounts(scope);
  }
  const sql = db();
  const packages = await sql<PackageRow[]>`
    select ${sql.unsafe(PACKAGE_COLUMNS)}
    from packages where ${scope}::bigint is null or manager_id = ${scope} order by id`;
  const batches = await sql<BatchRow[]>`
    select id::int as id, manager_id::int as manager_id, name, package_id::int as package_id,
           price::text as price, to_char(created_at, 'YYYY-MM-DD') as created_at
    from card_batches where ${scope}::bigint is null or manager_id = ${scope} order by id desc`;
  await absorbFirstUse(scope);
  const read = await bindCardDevices(await addReadings(await readSubscribers(scope), scope));
  let subscribers = read;
  // Ended cards leave once a day: by the 03:30 job, or by the first load of a day without it.
  if (force || due(cleanupAt.get(key) ?? 0, CARD_CLEANUP_MS, now)) {
    cleanupAt.set(key, now);
    const gone = new Set(await deleteEndedCards(read, packages.map(toPackage), scope));
    subscribers = read.filter((s) => !gone.has(s.id));
  }
  return { packages: packages.map(toPackage), subscribers, batches: batches.map(toBatch) };
}

/**
 * Deletes the cards a network chose to drop some days after they ended (its own settings),
 * from the panel and from FreeRADIUS. Returns the deleted accounts.
 */
async function deleteEndedCards(
  list: Subscriber[],
  packages: Package[],
  scope: number | null,
): Promise<number[]> {
  try {
    const sql = db();
    const policies = await sql<{ id: number; ended: number; spent: number }[]>`
      select id::int as id, card_delete_days as ended, card_quota_delete_days as spent
      from managers
      where (${scope}::bigint is null or id = ${scope})
        and (card_delete_days > 0 or card_quota_delete_days > 0)`;
    const byId = new Map(packages.map((p) => [p.id, p]));
    const deleted: number[] = [];
    for (const policy of policies) {
      const cards = list
        .filter((s) => s.managerId === policy.id && s.batchId !== null)
        .map((s) => ({ ...s, timeUp: usedUp(s, byId.get(s.packageId)) }));
      const ids = cardsToDelete(
        cards,
        { cardDeleteDays: policy.ended, cardQuotaDeleteDays: policy.spent },
        Date.now(),
      );
      if (ids.length === 0) continue;
      const names = cards.filter((c) => ids.includes(c.id)).map((c) => c.username);
      await sql`delete from subscribers where id = any(${ids}::bigint[]) and batch_id is not null`;
      await sql`insert into audit_log (actor, action, target)
        values ('system', 'cards_deleted', ${`${policy.id}:${ids.length}`})`;
      await syncRadius(policy.id, [], names);
      await forgetDeleted(policy.id, names);
      deleted.push(...ids);
    }
    return deleted;
  } catch (error) {
    console.error("ended cards could not be deleted", error);
    return [];
  }
}

/**
 * A card that locks to its first device learns that device from the first session
 * FreeRADIUS recorded for it; from then on RADIUS refuses any other device.
 */
async function bindCardDevices(list: Subscriber[]): Promise<Subscriber[]> {
  const waiting = list.filter((s) => s.lockMac && s.mac === "" && cardUsed(s));
  if (!hasRadius() || waiting.length === 0) return list;
  try {
    const key = await namer();
    const first = await radiusDb()<{ username: string; mac: string }[]>`
      select distinct on (username) username, callingstationid as mac from radacct
      where username = any(${waiting.map((s) => key(s.managerId, s.username))}) and callingstationid <> ''
      order by username, acctstarttime`;
    const seen = new Map(first.map((f) => [f.username, normalizeMac(f.mac)]));
    const macOf = { get: (s: Subscriber) => seen.get(key(s.managerId, s.username)) };
    const bound = waiting.filter((s) => macOf.get(s));
    if (bound.length === 0) return list;
    const sql = db();
    for (const s of bound) {
      await sql`update subscribers set mac = ${macOf.get(s) ?? ""} where id = ${s.id}`;
    }
    for (const managerId of new Set(bound.map((s) => s.managerId))) {
      await syncRadius(
        managerId,
        bound.filter((s) => s.managerId === managerId).map((s) => s.id),
      );
    }
    return list.map((s) =>
      macOf.get(s) && s.lockMac && s.mac === ""
        ? { ...s, mac: macOf.get(s) ?? "" }
        : s,
    );
  } catch (error) {
    console.error("card device binding failed", error);
    return list;
  }
}

/** True once install.sh has added the first-login table and trigger to radius_db. */
export async function firstUseReady(): Promise<boolean> {
  if (!hasRadius()) return false;
  try {
    const found = await radiusDb()<{ ready: boolean }[]>`
      select to_regclass('public.karty_first_use') is not null and exists (
        select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
        where t.tgrelid = to_regclass('public.radacct') and t.tgname = 'karty_first_use_start'
          and t.tgenabled in ('O', 'A') and p.proname = 'karty_first_use_start'
      ) as ready`;
    return found[0]?.ready === true;
  } catch {
    return false;
  }
}

/** Convert once, in bounded batches. Never invent a fresh start for a used account. */
async function convertPackageAccounts(scope: number | null): Promise<void> {
  if (!(await firstUseReady())) return;
  const sql = db();
  const key = await namer();
  let cursor = 0;
  for (;;) {
    const rows = await sql<{ id: number; manager_id: number; username: string; valid_minutes: number; network_end: string }[]>`
      select s.id::int, s.manager_id::int, s.username, p.valid_minutes,
        to_char(m.expires_at, 'YYYY-MM-DD') as network_end
      from subscribers s join packages p on p.id = s.package_id
      join managers m on m.id = s.manager_id
      where not s.first_use and s.id > ${cursor}
        and (${scope}::bigint is null or s.manager_id = ${scope})
      order by s.id limit 500`;
    if (rows.length === 0) return;
    // Unlike optional usage readings, failure here aborts conversion rather than resetting activation.
    const starts = await radiusDb()<{ username: string; at: string | null }[]>`
      select username, to_char(min(acctstarttime) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as at
      from radacct where username = any(${rows.map((r) => key(r.manager_id, r.username))}) group by username`;
    const first = new Map(starts.map((r) => [r.username, r.at]));
    const owners = new Map<number, number[]>();
    for (const r of rows) {
      const activation = packageActivation(r.valid_minutes, first.get(key(r.manager_id, r.username)) ?? null, r.network_end);
      const changed = await sql`update subscribers set first_use = true,
        started_at = ${activation.startedAt}, expires_at = ${activation.expiresAt}
        where id = ${r.id} and not first_use returning id`;
      if (changed.length) owners.set(r.manager_id, [...(owners.get(r.manager_id) ?? []), r.id]);
      cursor = r.id;
    }
    for (const [owner, ids] of owners) {
      if (!(await syncRadius(owner, ids))) {
        // Leave these eligible for a retry after the RADIUS connection recovers.
        await sql`update subscribers set first_use = false where id = any(${ids}::bigint[])`;
        throw new Error(NOT_IN_RADIUS);
      }
    }
  }
}

/**
 * Accounts whose validity waits for a first login: when FreeRADIUS has recorded that login,
 * its exact second and the end it gives are saved on the account. Returns the accounts changed.
 */
async function absorbFirstUse(scope: number | null): Promise<number[]> {
  if (!(await firstUseReady())) return [];
  try {
    const sql = db();
    const key = await namer();
    const found = await sql<{ id: number; manager_id: number; username: string }[]>`
      select s.id::int as id, s.manager_id::int as manager_id, s.username
      from subscribers s
      where s.first_use and s.started_at is null
        and (${scope}::bigint is null or s.manager_id = ${scope})`;
    const waiting = found.map((w) => ({ id: w.id, username: key(w.manager_id, w.username) }));
    if (waiting.length === 0) return [];
    const radius = radiusDb();
    const started = await radius<{ username: string; at: string; ends: string }[]>`
      select username, to_char(started_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as at,
        to_char(least(ends_at, coalesce(not_after, ends_at)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as ends
      from karty_first_use
      where started_at is not null and username = any(${waiting.map((w) => w.username)})`;
    if (started.length === 0) return [];
    const startOf = new Map(started.map((row) => [row.username, row]));
    const done: { id: number; username: string }[] = [];
    for (const account of waiting) {
      const activation = startOf.get(account.username);
      if (!activation) continue;
      await sql`
        update subscribers
        set started_at = ${activation.at}, expires_at = ${activation.ends}
        where id = ${account.id} and started_at is null`;
      done.push(account);
    }
    // Keep the activation row: concurrent RADIUS writes lock and reuse its authoritative end.
    return done.map((d) => d.id);
  } catch (error) {
    console.error("first-login validity could not be read", error);
    return [];
  }
}

const chunks = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

/**
 * Rewrites what FreeRADIUS checks for a network's subscribers (all of them, or only `ids`)
 * and removes the accounts in `removed` (usernames of this network). Returns false when
 * radius_db refused.
 */
export async function syncRadius(
  managerId: number,
  ids?: number[],
  removed: string[] = [],
  expiryEdits: Record<number, string> = {},
): Promise<boolean> {
  if (!hasRadius()) return true;
  try {
    const sql = db();
    const key = await namer();
    const scoped = await namesScoped();
    const name = (username: string) => key(managerId, username);
    const listed = scoped ? await networkRouters() : [];
    const ready = await firstUseReady();
    await absorbFirstUse(managerId);
    const managers = await sql<{ expires_at: string; suspended: boolean; idle_minutes: number }[]>`
      select to_char(expires_at, 'YYYY-MM-DD') as expires_at, suspended, idle_minutes
      from managers where id = ${managerId}`;
    const manager = managers[0];
    const stored = manager ? await readSubscribers(managerId, ids) : [];
    const storedExpiry = new Map(stored.map((s) => [s.id, s.expiresAt]));
    const subscribers = stored.map((s) =>
      expiryEdits[s.id] ? { ...s, expiresAt: expiryEdits[s.id]! } : s);
    const packages = await sql<PackageRow[]>`
      select ${sql.unsafe(PACKAGE_COLUMNS)} from packages where manager_id = ${managerId}`;
    const routers = await sql<RouterRow[]>`
      select id::int as id, host(tunnel_ip) as ip, state from servers
      where manager_id = ${managerId}`;
    const servers = routers.map((r) => ({ id: r.id, ip: r.ip, state: routerState(r.state) }));
    const byId = new Map(packages.map((p) => [p.id, toPackage(p)]));
    const network = {
      expiresAt: manager?.expires_at ?? "1970-01-01",
      suspended: manager?.suspended ?? true,
      idleMinutes: manager?.idle_minutes ?? 0,
    };
    type Row = { username: string; attribute: string; op: string; value: string };
    const names = [...subscribers.map((s) => name(s.username)), ...removed.map(name)];
    const mirrored: { id: number; at: string; ends: string; previous: string }[] = [];
    await radiusDb().begin(async (tx) => {
      if (scoped) {
        // FreeRADIUS finds an account's network through the router that asks.
        await tx`delete from karty_nas where not (nasip = any(${listed.map((l) => l.nasip)}))`;
        if (listed.length > 0) {
          await tx`insert into karty_nas ${tx(listed)}
                   on conflict (nasip) do update set scope = excluded.scope`;
        }
      }
      const activations = new Map<string, { at: string; ends: string }>();
      if (ready) {
        // Converted accounts already have an Accounting start: retain it under the same locks
        // as the trigger, so another login cannot start their validity again.
        for (const s of subscribers) {
          const pkg = byId.get(s.packageId);
          if (!s.firstUse || !pkg) continue;
          await tx`insert into karty_first_use (username, valid_seconds, tz, not_after, started_at, ends_at)
            values (${name(s.username)}, ${pkg.validMinutes * 60}, ${serverZone()},
              ${new Date(Math.min(expiryMs(network.expiresAt), expiryMs(s.expiresAt)))},
              ${s.startedAt ? new Date(s.startedAt + 'Z') : null}, ${s.startedAt ? new Date(expiryMs(s.expiresAt)) : null})
            on conflict (username) do update set started_at = excluded.started_at,
              ends_at = excluded.ends_at, valid_seconds = excluded.valid_seconds,
              not_after = excluded.not_after, tz = excluded.tz
            where karty_first_use.started_at is null`;
        }
        // Capture a login that committed while the old account was being converted.
        // The activation row lock serializes this with the Accounting trigger.
        for (const part of chunks(names, 5000)) {
          await tx`update karty_first_use f set started_at = h.at,
            ends_at = least(h.at + f.valid_seconds * interval '1 second', coalesce(f.not_after, h.at + f.valid_seconds * interval '1 second'))
            from (select username, min(acctstarttime) as at from radacct
              where username = any(${part}) group by username) h
            where f.username = h.username and f.started_at is null and h.at is not null`;
        }
        // Explicit renewal only: lock the activation just like Accounting, never reset its start.
        // Routine sync/package edits must not replace an already activated account's end.
        for (const s of subscribers) {
          const requested = expiryEdits[s.id];
          if (!requested || !s.firstUse) continue;
          const end = new Date(Math.min(expiryMs(requested), expiryMs(network.expiresAt)));
          await tx`update karty_first_use set not_after = ${end},
            ends_at = case when started_at is null then ends_at else ${end} end
            where username = ${name(s.username)}`;
        }
        for (const part of chunks(names, 5000)) {
          const rows = await tx<{ username: string; at: string | null; ends: string | null }[]>`
            select username, to_char(started_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as at,
              to_char(least(ends_at, coalesce(not_after, ends_at)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as ends
            from karty_first_use where username = any(${part}) for update`;
          for (const row of rows)
            if (row.at && row.ends) activations.set(row.username, { at: row.at, ends: row.ends });
        }
      }
      const check: Row[] = [];
      const reply: Row[] = [];
      const members: { username: string; groupname: string; priority: number }[] = [];
      const groups = new Map<string, { groupname: string; attribute: string; op: string; value: string }[]>();
      const waiting: { username: string; valid_seconds: number; tz: string; not_after: Date }[] =
        [];
      for (const original of subscribers) {
        const activation = original.firstUse ? activations.get(name(original.username)) : undefined;
        const sub = activation
          ? { ...original, startedAt: activation.at, expiresAt: activation.ends }
          : original;
        if (activation && expiryEdits[original.id])
          mirrored.push({ id: original.id, ...activation, previous: storedExpiry.get(original.id) ?? original.expiresAt });
        const pkg = byId.get(sub.packageId);
        const held = sub.firstUse && sub.startedAt === null && !ready;
        const routerIps = allowedRouterIps(sub, servers, pkg);
        const rows = radiusRows(
          held ? { ...sub, suspended: true } : sub,
          pkg,
          network,
          routerIps,
          serverOffset,
        );
        if (rows.group) {
          members.push({ username: name(sub.username), groupname: rows.group, priority: 0 });
          if (!groups.has(rows.group))
            groups.set(
              rows.group,
              routerGroup(routerIps).check.map((row) => ({ groupname: rows.group ?? "", ...row })),
            );
        }
        check.push(...rows.check.map((row) => ({ username: name(sub.username), ...row })));
        reply.push(...rows.reply.map((row) => ({ username: name(sub.username), ...row })));
        const seconds = pendingValidity(sub, pkg);
        if (seconds !== null)
          waiting.push({
            username: name(sub.username),
            valid_seconds: seconds,
            tz: serverZone(),
            not_after: new Date(Math.min(expiryMs(sub.expiresAt), expiryMs(network.expiresAt))),
          });
      }
      for (const part of chunks(names, 5000)) {
        await tx`delete from radcheck where username = any(${part})`;
        await tx`delete from radreply where username = any(${part})`;
        await tx`delete from radusergroup
          where username = any(${part}) and groupname like ${ROUTER_GROUP_PREFIX + "%"}`;
      }
      for (const part of chunks(check, 2000)) await tx`insert into radcheck ${tx(part)}`;
      for (const part of chunks(reply, 2000)) await tx`insert into radreply ${tx(part)}`;
      // Several routers: the limit is a group that refuses every other router (routerGroup).
      for (const [name, rows] of groups) {
        await tx`delete from radgroupcheck where groupname = ${name}`;
        await tx`insert into radgroupcheck ${tx(rows)}`;
      }
      for (const part of chunks(members, 2000)) await tx`insert into radusergroup ${tx(part)}`;
      await tx`delete from radgroupcheck g
        where g.groupname like ${ROUTER_GROUP_PREFIX + "%"}
          and not exists (select 1 from radusergroup u where u.groupname = g.groupname)`;
      if (ready) {
        const still = [
          ...waiting.map((row) => row.username),
          ...subscribers
            .filter((s) => s.firstUse && (s.startedAt || activations.has(name(s.username))))
            .map((s) => name(s.username)),
        ];
        for (const part of chunks(names, 5000))
          await tx`delete from karty_first_use
          where username = any(${part}) and not (username = any(${still}))`;
        for (const part of chunks(waiting, 2000))
          await tx`insert into karty_first_use ${tx(part)}
          on conflict (username) do update set valid_seconds = excluded.valid_seconds,
            tz = excluded.tz, not_after = excluded.not_after where karty_first_use.started_at is null`;
      }
    });
    for (const row of mirrored)
      await sql`update subscribers set started_at = ${row.at}, expires_at = ${row.ends}
        where id = ${row.id} and manager_id = ${managerId} and expires_at = ${row.previous}`;
    return true;
  } catch (error) {
    console.error("radius_db sync failed", error);
    return false;
  }
}

let healed = false;

/**
 * Accounts written before router groups existed carry a NAS-IP-Address pattern that
 * FreeRADIUS cannot read, so it refuses them. Once per process, rewrite their networks.
 */
export async function healRouterChecks(): Promise<void> {
  if (healed || !hasRadius()) return;
  try {
    const broken = await radiusDb()<{ username: string }[]>`
      select distinct username from radcheck where attribute = 'NAS-IP-Address' and op = '=~'`;
    // Accounts written before sessions were reported every minute get the new reply too.
    const quiet = await radiusDb()<{ username: string }[]>`
      select distinct c.username from radcheck c
      where not exists (select 1 from radreply r
        where r.username = c.username and r.attribute = 'Acct-Interim-Interval')`;
    const stale = [...broken, ...quiet].map((b) => b.username);
    if (stale.length > 0) {
      const owners = await db()<{ id: number }[]>`
        select distinct manager_id::int as id from subscribers
        where username = any(${stale.map(bareName)})`;
      for (const owner of owners) if (!(await syncRadius(owner.id))) return;
    }
    healed = true;
  } catch (error) {
    console.error("old router checks could not be rewritten", error);
  }
}

const NOT_IN_RADIUS =
  "حُفظ التغيير في اللوحة لكن تعذّرت كتابته في قاعدة RADIUS. تأكد أن radius_db تعمل ثم احفظ مرة أخرى.";
const SIGNED_OUT = "انتهت جلسة الدخول. سجّل الدخول من جديد.";
const NOT_YOURS = "هذا السجل ليس من شبكتك.";

type PgError = { code?: string; constraint_name?: string };
const DUPLICATE: Record<string, string> = {
  subscribers_username_key: "اسم المستخدم مستخدم لمشترك آخر. اختر اسماً مختلفاً.",
  subscribers_manager_username_key: "اسم المستخدم مستخدم لمشترك آخر في هذه الشبكة. اختر اسماً مختلفاً.",
  packages_manager_id_name_key: "يوجد باقة بهذا الاسم في الشبكة.",
  card_batches_manager_id_name_key: "يوجد دفعة بهذا الاسم في الشبكة.",
};

const mayUse = (user: SessionUser, managerId: number) =>
  user.role === "admin" || user.managerId === managerId;

/** What the plan of a manager's network lets him do; the administration may do everything. */
export async function managerMay(user: SessionUser, permission: PlanPermission): Promise<boolean> {
  if (user.role !== "manager") return true;
  const rows = await db()<{ permissions: Plan["permissions"] | null }[]>`
    select p.permissions from managers m join plans p on p.id = m.plan_id
    where m.id = ${user.managerId}`;
  return planAllows(user, { permissions: rows[0]?.permissions ?? {} }, permission);
}

/** Runs one change for the administration or for the network's own manager. */
async function change(
  action: string,
  run: (
    user: SessionUser,
  ) => Promise<string | { managerId: number; ids?: number[]; removed?: string[]; note?: string; expiryEdits?: Record<number, string> }>,
  needs?: PlanPermission,
): Promise<SaveResult> {
  const user = await readUser();
  if (!user) return { ok: false, error: SIGNED_OUT };
  try {
    if (needs && !(await managerMay(user, needs))) return { ok: false, error: NOT_IN_PLAN };
    const done = await run(user);
    if (typeof done === "string") return { ok: false, error: done };
    await db()`insert into audit_log (actor, action, target, details)
               values (${user.username}, ${action}, ${String(done.managerId)},
                       ${done.note ? db().json({ note: done.note }) : null})`;
    const written = await syncRadius(done.managerId, done.ids, done.removed, done.expiryEdits);
    if (written && done.removed?.length) await forgetDeleted(done.managerId, done.removed);
    if (written && done.expiryEdits && hasRadius()) {
      const live = await extendOpenSessions(user, Object.keys(done.expiryEdits).map(Number));
      if (!live) return { ok: false, error: "حُفظ تاريخ الانتهاء في RADIUS، لكن لم يؤكد الراوتر تحديث جميع الاتصالات الحالية. تحقق من اتصال النفق وقبول طلبات RADIUS الواردة ثم أعد حفظ تاريخ الانتهاء." };
    }
    return written ? { ok: true } : { ok: false, error: NOT_IN_RADIUS };
  } catch (error) {
    const pg = error as PgError;
    if (pg.code === "23505") {
      return { ok: false, error: DUPLICATE[pg.constraint_name ?? ""] ?? "القيمة مستخدمة من قبل." };
    }
    if (pg.code === "23503") {
      return {
        ok: false,
        error: "لا يمكن حذف باقة عليها مشتركون أو كروت. انقلهم إلى باقة أخرى أولاً.",
      };
    }
    console.error(error);
    return { ok: false, error: "تعذّر الحفظ في قاعدة البيانات. حاول مرة أخرى." };
  }
}

/** A few usernames for the activity log: "a، b، c و4 غيرها". */
const namesNote = (names: string[]) =>
  names.length <= 3 ? names.join("، ") : `${names.slice(0, 3).join("، ")} و${names.length - 3} غيرها`;

/**
 * Removes what FreeRADIUS still remembers of these usernames of one network: their sessions and first login.
 * Run for every new account too, so a name that was used before starts with no time, usage
 * or validity of the account that held it.
 */
export async function clearHistory(managerId: number, usernames: string[]): Promise<void> {
  if (!hasRadius() || usernames.length === 0) return;
  try {
    const key = await namer();
    const names = usernames.map((username) => key(managerId, username));
    const radius = radiusDb();
    const firstUse = await firstUseReady();
    for (const part of chunks(names, 2000)) {
      await radius`delete from radacct where username = any(${part})`;
      if (firstUse) await radius`delete from karty_first_use where username = any(${part})`;
    }
  } catch (error) {
    console.error("account history could not be cleared", error);
  }
}

/** After accounts are deleted: their history goes with them unless the network keeps it. */
async function forgetDeleted(managerId: number, names: string[]): Promise<void> {
  try {
    const rows = await db()<{ purge: boolean }[]>`
      select purge_history as purge from managers where id = ${managerId}`;
    if (rows[0]?.purge !== false) await clearHistory(managerId, names);
  } catch (error) {
    console.error("history of deleted accounts was kept", error);
  }
}

export type PackageInput = Omit<Package, "id"> & { id: number | null };

export const savePackage = (input: PackageInput) =>
  change(
    "package_saved",
    async (user) => {
      if (!mayUse(user, input.managerId)) return NOT_YOURS;
      const problem = packageError(input);
      if (problem) return problem;
      const sql = db();
      if (input.serverId !== null) {
        const router = await sql`
        select 1 from servers where id = ${input.serverId} and manager_id = ${input.managerId}`;
        if (router.length === 0) return "السيرفر المختار ليس من سيرفرات هذه الشبكة.";
      }
      const row = {
        name: input.name,
        down_mbps: input.downMbps,
        up_mbps: input.upMbps,
        valid_minutes: input.validMinutes,
        time_minutes: input.timeMinutes,
        server_id: input.serverId,
        idle_minutes: input.idleMinutes,
        price: input.price,
      };
      if (input.id === null) {
        await sql`insert into packages ${sql({ ...row, manager_id: input.managerId })}`;
      } else {
        const done = await sql`
        update packages set ${sql(row)}
        where id = ${input.id} and manager_id = ${input.managerId} returning id`;
        if (done.length === 0) return "هذه الباقة غير موجودة.";
      }
      // A changed speed, time or router reaches every subscriber of the package.
      return { managerId: input.managerId, note: input.name };
    },
    "packages",
  );

export const deletePackage = (id: number) =>
  change(
    "package_deleted",
    async (user) => {
      const sql = db();
      const rows = await sql<{ manager_id: number }[]>`
      select manager_id::int as manager_id from packages where id = ${id}`;
      const owner = rows[0]?.manager_id;
      if (owner === undefined) return "هذه الباقة غير موجودة.";
      if (!mayUse(user, owner)) return NOT_YOURS;
      await sql`delete from packages where id = ${id}`;
      return { managerId: owner, ids: [] };
    },
    "packages",
  );

export type SubscriberInput = Omit<
  Subscriber,
  | "id"
  | "onlineServerId"
  | "ip"
  | "usedBytes"
  | "usedSeconds"
  | "firstUsedAt"
  | "createdAt"
  | "batchId"
  | "lockMac"
  | "firstUse"
  | "startedAt"
> & {
  id: number | null;
};

/** Saving a stopped account also ends the session it has open now, like the row's stop button. */
export const saveSubscriber = async (input: SubscriberInput) => {
  const result = await saveSubscriberRecord(input);
  if (result.ok && input.suspended && input.id !== null)
    await disconnectSubscribers([input.id], "subscribers_stopped");
  return result;
};

const saveSubscriberRecord = (input: SubscriberInput) =>
  change(input.id === null ? "subscriber_created" : "subscriber_saved", async (user) => {
    if (!mayUse(user, input.managerId)) return NOT_YOURS;
    const sql = db();
    const mac = input.mac === "" ? "" : normalizeMac(input.mac);
    const packages = await sql<{ id: number }[]>`
      select id::int as id from packages where manager_id = ${input.managerId}`;
    const servers = await sql<{ id: number }[]>`
      select id::int as id from servers where manager_id = ${input.managerId}`;
    const problem =
      input.mac !== "" && mac === ""
        ? "الماك أدرس غير صحيح. مثال: AA:BB:CC:DD:EE:FF"
        : subscriberError({ ...input, mac }, [], packages, servers);
    if (problem) return problem;
    const selected = await sql<{ valid_minutes: number; network_end: string }[]>`
      select p.valid_minutes, to_char(m.expires_at, 'YYYY-MM-DD') as network_end
      from packages p join managers m on m.id = p.manager_id
      where p.id = ${input.packageId} and p.manager_id = ${input.managerId}`;
    const pkg = selected[0];
    if (!pkg) return "اختر الباقة.";
    if (hasRadius() && !(await firstUseReady())) return "نفّذ تحديث إعدادات RADIUS على الخادم أولاً بواسطة deploy/install.sh.";
    const old = input.id === null ? undefined : (await readSubscribers(input.managerId, [input.id]))[0];
    const recorded = old && !old.startedAt && hasRadius() ? await radiusDb()<{ at: string | null }[]>`
      select to_char(min(acctstarttime) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as at
      from radacct where username = ${(await namer())(input.managerId, old.username)}` : [];
    const activation = packageActivation(pkg.valid_minutes, old?.startedAt ?? recorded[0]?.at ?? null, pkg.network_end);
    const row = {
      package_id: input.packageId,
      server_id: input.serverId,
      service: input.service,
      password: input.password,
      first_name: input.firstName.trim(),
      last_name: input.lastName.trim(),
      sessions: input.sessions,
      mac,
      expires_at: old && input.expiresAt !== old.expiresAt ? input.expiresAt
        : old?.firstUse && old.startedAt ? old.expiresAt : activation.expiresAt,
      first_use: true,
      started_at: activation.startedAt,
      suspended: input.suspended,
      mobile: input.mobile.trim(),
      address: input.address.trim(),
      notes: input.notes.trim(),
      static_ip: input.staticIp.trim(),
    };
    if (input.id !== null) {
      // The username is the RADIUS account itself and never changes after creation.
      const done = await sql`
        update subscribers set ${sql(row)}
        where id = ${input.id} and manager_id = ${input.managerId} returning id`;
      return done.length === 0
        ? "هذا المشترك غير موجود."
        : { managerId: input.managerId, ids: [input.id], note: old?.username ?? input.username,
            ...(old && input.expiresAt !== old.expiresAt ? { expiryEdits: { [input.id]: input.expiresAt } } : {}) };
    }
    const block = await newSubscriberBlock(input.managerId);
    if (block) return block;
    if (await heldElsewhere(input.managerId, [input.username])) return HELD_ELSEWHERE;
    const made = await sql<{ id: number }[]>`
      insert into subscribers ${sql({ ...row, manager_id: input.managerId, username: input.username })}
      returning id::int as id`;
    // The name may have belonged to a deleted account: nothing of it reaches the new one.
    await clearHistory(input.managerId, [input.username]);
    return { managerId: input.managerId, ids: made.map((m) => m.id), note: input.username };
  });

const HELD_ELSEWHERE = "اسم المستخدم مستخدم لمشترك آخر. اختر اسماً مختلفاً.";

/**
 * Until FreeRADIUS on this server tells networks apart, a username another network holds
 * cannot be given to this one: both would be the same account to FreeRADIUS.
 */
export async function heldElsewhere(managerId: number, usernames: string[]): Promise<boolean> {
  if (usernames.length === 0 || (await namesScoped())) return false;
  const rows = await db()`
    select 1 from subscribers
    where manager_id <> ${managerId} and username = any(${usernames}) limit 1`;
  return rows.length > 0;
}

/** Arabic reason the network takes no new subscriber now (expired, suspended or at its limit). */
async function newSubscriberBlock(managerId: number): Promise<string | null> {
  const sql = db();
  const today = isoToday();
  const rows = await sql<
    (Pick<Manager, "suspended"> & {
      expires_at: string;
      plan_name: string | null;
      max_active: number | null;
      block_new: boolean | null;
    })[]
  >`
    select m.suspended, to_char(m.expires_at, 'YYYY-MM-DD') as expires_at, p.name as plan_name,
           p.max_active_subscribers as max_active, p.block_new_at_limit as block_new
    from managers m left join plans p on p.id = m.plan_id where m.id = ${managerId}`;
  const manager = rows[0];
  if (!manager) return "هذه الشبكة غير موجودة.";
  if (manager.suspended) return "أوقفت الإدارة هذه الشبكة، لا يمكن إضافة مشتركين.";
  if (manager.expires_at < today) return `انتهى اشتراك الشبكة بتاريخ ${manager.expires_at}.`;
  const active = await onlineNow(managerId);
  const plan: Plan | undefined =
    manager.max_active === null
      ? undefined
      : {
          id: "",
          name: manager.plan_name ?? "",
          maxActiveSubscribers: manager.max_active,
          maxServers: 0,
          blockNewAtLimit: manager.block_new ?? true,
        };
  if (!canAddSubscriber(plan, active)) {
    return `وصلت الشبكة إلى حد خطة «${plan?.name ?? ""}» (${plan?.maxActiveSubscribers ?? 0} متصل الآن). المشتركون الحاليون يكملون، ولا يُضاف مشترك جديد حتى ترقية الخطة أو نقص عدد المتصلين.`;
  }
  return null;
}

/** Accounts of the network connected now: what a plan's limit counts. */
async function onlineNow(managerId: number): Promise<number> {
  if (!hasRadius()) return 0;
  const own = await db()<{ username: string }[]>`
    select username from subscribers where manager_id = ${managerId}`;
  if (own.length === 0) return 0;
  const key = await namer();
  const names = own.map((o) => key(managerId, o.username));
  await closeLostSessions(names);
  const open = await radiusDb()<{ n: number }[]>`
    select count(distinct username)::int as n from radacct
    where acctstoptime is null and username = any(${names})`;
  return open[0]?.n ?? 0;
}

/** Generates a batch of cards: each card is an account FreeRADIUS accepts at once. */
export const createBatch = (input: BatchInput) =>
  change(
    "batch_created",
    async (user) => {
      if (!mayUse(user, input.managerId)) return NOT_YOURS;
      const sql = db();
      const packages = await sql<{ id: number }[]>`
      select id::int as id from packages where manager_id = ${input.managerId}`;
      const servers = await sql<{ id: number }[]>`
      select id::int as id from servers where manager_id = ${input.managerId}`;
      const problem = batchError(input, packages, servers);
      if (problem) return problem;
      const block = await newSubscriberBlock(input.managerId);
      if (block) return block;
      if (input.firstUse && hasRadius() && !(await firstUseReady())) {
        return "صلاحية «من أول دخول» تحتاج تحديث قاعدة RADIUS على الخادم: نفّذ sudo bash deploy/install.sh ثم أعد المحاولة.";
      }
      // Names are drawn a little wide, then the ones another account holds are dropped: an
      // account of this network, or of any network while FreeRADIUS cannot tell them apart.
      const scoped = await namesScoped();
      const drawn = generateCards(
        { ...input, count: Math.ceil(input.count * 1.2) + 5 },
        () => false,
        randomInt,
      );
      const held = await sql<{ username: string }[]>`
      select username from subscribers where username = any(${drawn.map((c) => c.username)})
        and (not ${scoped}::boolean or manager_id = ${input.managerId})`;
      const busy = new Set(held.map((h) => h.username));
      const cards = drawn.filter((c) => !busy.has(c.username)).slice(0, input.count);
      if (cards.length < input.count) {
        return "تعذّر إيجاد أسماء مستخدمين كافية غير مستخدمة. زد طول اسم المستخدم أو غيّر البادئة.";
      }
      const name = input.name.trim();
      const ids = await sql.begin(async (tx) => {
        const made = await tx<{ id: number }[]>`
        insert into card_batches (manager_id, name, package_id, price)
        values (${input.managerId}, ${name}, ${input.packageId}, ${input.price})
        returning id::int as id`;
        const batchId = made[0]?.id ?? 0;
        const rows = cards.map((card) => ({
          manager_id: input.managerId,
          package_id: input.packageId,
          server_id: input.serverId,
          service: input.service,
          username: card.username,
          password: card.password,
          first_name: name,
          sessions: input.sessions,
          expires_at: input.expiresAt,
          batch_id: batchId,
          lock_mac: input.lockMac,
          first_use: input.firstUse,
        }));
        const out: number[] = [];
        for (const part of chunks(rows, 500)) {
          const saved = await tx<{ id: number }[]>`
          insert into subscribers ${tx(part)} returning id::int as id`;
          out.push(...saved.map((r) => r.id));
        }
        return out;
      });
      await clearHistory(input.managerId, cards.map((card) => card.username));
      return { managerId: input.managerId, ids, note: `${name} (${cards.length} كرت)` };
    },
    "cards",
  );

export const deleteBatch = (id: number) =>
  change(
    "batch_deleted",
    async (user) => {
      const sql = db();
      const rows = await sql<{ manager_id: number; name: string }[]>`
      select manager_id::int as manager_id, name from card_batches where id = ${id}`;
      const owner = rows[0]?.manager_id;
      if (owner === undefined) return "هذه الدفعة غير موجودة.";
      if (!mayUse(user, owner)) return NOT_YOURS;
      const cards = await sql<{ username: string }[]>`
      select username from subscribers where batch_id = ${id}`;
      // The cards go with their batch (ON DELETE CASCADE).
      await sql`delete from card_batches where id = ${id}`;
      return {
        managerId: owner,
        ids: [],
        removed: cards.map((c) => c.username),
        note: `${rows[0]?.name ?? ""} (${cards.length} كرت)`,
      };
    },
    "deleteAccounts",
  );

/** The subscribers among `ids` the account may change, grouped under their one network. */
async function owned(
  user: SessionUser,
  ids: number[],
): Promise<{ managerId: number; ids: number[]; usernames: string[] } | string> {
  const rows = await db()<{ id: number; manager_id: number; username: string }[]>`
    select id::int as id, manager_id::int as manager_id, username from subscribers
    where id = any(${ids}::bigint[])`;
  const first = rows[0];
  if (!first) return "لم يُعثر على المشتركين المحددين.";
  if (rows.some((r) => r.manager_id !== first.manager_id)) {
    return "حدّد مشتركي شبكة واحدة في كل مرة.";
  }
  if (!mayUse(user, first.manager_id)) return NOT_YOURS;
  return {
    managerId: first.manager_id,
    ids: rows.map((r) => r.id),
    usernames: rows.map((r) => r.username),
  };
}

export const patchSubscribers = async (
  ids: number[],
  patch: { suspended?: boolean; expiresAt?: string },
) => {
  const result = await changeSubscribers(ids, patch);
  // A stopped account is refused at its next login; this also ends the session it has open now.
  if (result.ok && patch.suspended === true)
    await disconnectSubscribers(ids, "subscribers_stopped");
  return result;
};

const changeSubscribers = (ids: number[], patch: { suspended?: boolean; expiresAt?: string }) =>
  change("subscribers_updated", async (user) => {
    if (patch.expiresAt !== undefined && !isExpiry(patch.expiresAt)) return "اختر تاريخ انتهاء الاشتراك.";
    const mine = await owned(user, ids);
    if (typeof mine === "string") return mine;
    const row: Record<string, string | boolean> = {};
    if (patch.suspended !== undefined) row["suspended"] = patch.suspended;
    if (patch.expiresAt !== undefined) row["expires_at"] = patch.expiresAt;
    if (Object.keys(row).length === 0) return "لا يوجد تغيير.";
    const sql = db();
    await sql`update subscribers set ${sql(row)} where id = any(${mine.ids}::bigint[])`;
    const what = patch.suspended === true ? "إيقاف" : patch.suspended === false ? "تشغيل" : "تجديد";
    return { managerId: mine.managerId, ids: mine.ids, note: `${what}: ${namesNote(mine.usernames)}`,
      ...(patch.expiresAt !== undefined ? { expiryEdits: Object.fromEntries(mine.ids.map((id) => [id, patch.expiresAt!])) } : {}) };
  });

export const deleteSubscribers = async (ids: number[]) => {
  // The open sessions are read before the accounts go, then ended once RADIUS forgot them.
  const user = await readUser();
  const open = user ? await openSessions(user, ids) : [];
  const result = await removeSubscribers(ids);
  if (result.ok) await endSessions(open);
  return result;
};

/** After database sync, extend every current device on its own NAS without reconnecting it. */
async function extendOpenSessions(user: SessionUser, ids: number[]): Promise<boolean> {
  const mine = await owned(user, ids);
  if (typeof mine === "string") return false;
  const sql = db();
  const key = await namer();
  const accounts = await readSubscribers(mine.managerId, ids);
  const byName = new Map(accounts.map((s) => [key(mine.managerId, s.username), s]));
  const radius = radiusDb();
  const open = await radius<{ username: string; nas: string | null; session: string | null; ip: string | null }[]>`
    select username, host(nasipaddress) as nas, acctsessionid as session, host(framedipaddress) as ip
    from radacct where acctstoptime is null and username = any(${[...byName.keys()]})`;
  if (open.length === 0) return true;
  const usage = await radius<{ username: string; seconds: string }[]>`
    select username, sum(case when acctstoptime is null then
      greatest(coalesce(acctsessiontime, 0), coalesce(extract(epoch from now() - acctstarttime), 0))
      else coalesce(acctsessiontime, 0) end)::text as seconds
    from radacct where username = any(${[...byName.keys()]}) group by username`;
  const used = new Map(usage.map((u) => [u.username, Number(u.seconds)]));
  const packages = await sql<PackageRow[]>`select ${sql.unsafe(PACKAGE_COLUMNS)} from packages where manager_id = ${mine.managerId}`;
  const byId = new Map(packages.map((p) => [p.id, toPackage(p)]));
  const managers = await sql<{ end: string; suspended: boolean }[]>`
    select to_char(expires_at, 'YYYY-MM-DD') as end, suspended from managers where id = ${mine.managerId}`;
  const manager = managers[0];
  if (!manager) return false;
  const routers = await sql<{ ip: string; secret: string }[]>`
    select host(s.tunnel_ip) as ip, c.radius_secret as secret from servers s
    join server_credentials c on c.server_id = s.id where s.manager_id = ${mine.managerId}`;
  const secrets = new Map(routers.map((r) => [r.ip, r.secret]));
  const settings = await sql<{ port: number | null }[]>`select (value->>'coaPort')::int as port from settings where key = 'panel'`;
  const port = settings[0]?.port ?? 3799;
  let confirmed = true;
  for (const part of chunks(open, 8)) {
    const answers = await Promise.all(part.map(async (o) => {
      const sub = byName.get(o.username);
      const secret = secrets.get(o.nas ?? "");
      if (!sub || !o.nas || !secret || (!o.session && !o.ip)) return false;
      const pkg = byId.get(sub.packageId);
      if (!pkg) return false;
      const end = expiryMs(sub.expiresAt) < expiryMs(manager.end) ? sub.expiresAt : manager.end;
      const seconds = sub.suspended || manager.suspended ? 0 : accountLeft(
        { ...sub, expiresAt: end, usedSeconds: used.get(o.username) ?? 0 }, pkg,
        new Date().toISOString().slice(0, 19));
      const session = { username: bareName(o.username), sessionId: o.session ?? "", ip: o.ip };
      return seconds > 0 ? updateSessionTimeout(o.nas, port, secret, session, seconds)
        : disconnectSession(o.nas, port, secret, session);
    }));
    if (answers.some((answer) => !answer)) confirmed = false;
  }
  return confirmed;
}

type RouterSession = { routerIp: string; secret: string; session: OpenSession };

/** The sessions the accounts in `ids` have open now, each with its router's secret. */
async function openSessions(user: SessionUser, ids: number[]): Promise<RouterSession[]> {
  if (!hasRadius()) return [];
  const mine = await owned(user, ids);
  if (typeof mine === "string") return [];
  const key = await namer();
  const open = await radiusDb()<
    { username: string; nas: string | null; session: string | null; ip: string | null }[]
  >`
    select username, host(nasipaddress) as nas, acctsessionid as session,
           host(framedipaddress) as ip
    from radacct where acctstoptime is null
      and username = any(${mine.usernames.map((u) => key(mine.managerId, u))})`;
  if (open.length === 0) return [];
  const routers = await db()<{ ip: string; secret: string }[]>`
    select host(s.tunnel_ip) as ip, c.radius_secret as secret
    from servers s join server_credentials c on c.server_id = s.id
    where s.manager_id = ${mine.managerId}`;
  const secretOf = new Map(routers.map((r) => [r.ip, r.secret]));
  return open.flatMap((o) => {
    const secret = secretOf.get(o.nas ?? "");
    return secret && o.nas
      ? [
          {
            routerIp: o.nas,
            secret,
            // The router knows the account by its own username.
            session: { username: bareName(o.username), sessionId: o.session ?? "", ip: o.ip },
          },
        ]
      : [];
  });
}

async function endSessions(sessions: RouterSession[]): Promise<number> {
  if (sessions.length === 0) return 0;
  const settings = await db()<{ port: number | null }[]>`
    select (value->>'coaPort')::int as port from settings where key = 'panel'`;
  const port = settings[0]?.port ?? 3799;
  let done = 0;
  // A few at a time: each request waits on its router for up to a few seconds.
  for (const part of chunks(sessions, 8)) {
    const answers = await Promise.all(
      part.map((s) => disconnectSession(s.routerIp, port, s.secret, s.session)),
    );
    done += answers.filter(Boolean).length;
  }
  return done;
}

/** Ends the sessions the accounts in `ids` have open now. They may log in again unless stopped. */
export async function disconnectSubscribers(
  ids: number[],
  action = "subscribers_disconnected",
): Promise<DisconnectResult> {
  const user = await readUser();
  if (!user) return { ok: false, error: SIGNED_OUT };
  try {
    // Stopping an account always ends its session; ending one on request is a plan feature.
    if (action === "subscribers_disconnected" && !(await managerMay(user, "disconnect"))) {
      return { ok: false, error: NOT_IN_PLAN };
    }
    const mine = await owned(user, ids);
    if (typeof mine === "string") return { ok: false, error: mine };
    const sessions = await openSessions(user, ids);
    const done = await endSessions(sessions);
    await db()`insert into audit_log (actor, action, target, details)
               values (${user.username}, ${action}, ${String(mine.managerId)},
                       ${db().json({ accounts: mine.usernames.slice(0, 50), sessions: done })})`;
    if (sessions.length > 0 && done === 0) {
      return {
        ok: false,
        error:
          "لم يردّ الراوتر على طلب الفصل. تأكد أن النفق متصل وأن سكريبت التفعيل الحالي مُلصق في الراوتر.",
      };
    }
    return { ok: true, done };
  } catch (error) {
    console.error("disconnect failed", error);
    return { ok: false, error: "تعذّر إرسال طلب الفصل إلى الراوتر." };
  }
}

const removeSubscribers = (ids: number[]) =>
  change(
    "subscribers_deleted",
    async (user) => {
      const mine = await owned(user, ids);
      if (typeof mine === "string") return mine;
      await db()`delete from subscribers where id = any(${mine.ids}::bigint[])`;
      return {
        managerId: mine.managerId,
        ids: [],
        removed: mine.usernames,
        note: namesNote(mine.usernames),
      };
    },
    "deleteAccounts",
  );

/** What a subscriber sees about his own account after proving its password. */
export async function lookupUsage(username: string, password: string): Promise<UsageResult> {
  const sql = db();
  const key = `usage:${username}`;
  const failed = await sql<{ n: number }[]>`
    select count(*)::int as n from audit_log
    where action = 'usage_failed' and target = ${key} and at > now() - interval '15 minutes'`;
  if ((failed[0]?.n ?? 0) >= 5) {
    return { ok: false, error: "محاولات كثيرة خاطئة. حاول مرة أخرى بعد 15 دقيقة." };
  }
  const rows = await sql<
    (SubscriberRow & { down_mbps: number; up_mbps: number; time_minutes: number })[]
  >`
    select ${sql.unsafe(SUBSCRIBER_COLUMNS)}, p.down_mbps::float8 as down_mbps,
           p.up_mbps::float8 as up_mbps, p.time_minutes
    from subscribers s join packages p on p.id = s.package_id where s.username = ${username}`;
  // Two networks may hold this username: the password says whose account it is.
  const row = rows.find((r) => r.password === password);
  if (!row) {
    await sql`insert into audit_log (actor, action, target) values (${username}, 'usage_failed', ${key})`;
    return { ok: false, error: "اسم المستخدم أو كلمة المرور غير صحيحة." };
  }
  const [read] = await addReadings([toSubscriber(row)], row.manager_id);
  if (!read) return { ok: false, error: "تعذّرت قراءة الحساب." };
  const sub = { ...read, timeUp: usedUp(read, { timeMinutes: row.time_minutes }) };
  return {
    ok: true,
    name: `${sub.firstName} ${sub.lastName}`.trim(),
    state: subscriberState(sub, isoNow()),
    speed: speedLabel({ downMbps: row.down_mbps, upMbps: row.up_mbps }),
    usedBytes: sub.usedBytes,
    expiresAt: sub.expiresAt,
  };
}

export type ImportInput = {
  managerId: number;
  packageId: number;
  service: ServiceType;
  /** The end of accounts whose file names none. */
  expiresAt: string;
  /** Accounts this network already has are rewritten from the file; otherwise they are skipped. */
  update: boolean;
  accounts: ImportedAccount[];
};

/**
 * Brings the accounts of another RADIUS system into one network. While FreeRADIUS cannot tell
 * networks apart, a name another network holds is skipped.
 */
export async function importAccounts(input: ImportInput): Promise<ImportResult> {
  const counts = { added: 0, updated: 0, skipped: 0 };
  const result = await change("accounts_imported", async (user) => {
    if (user.role !== "admin") return "استيراد الحسابات من الإدارة فقط.";
    if (input.accounts.length > MAX_IMPORT) return `حتى ${MAX_IMPORT} حساب في كل استيراد.`;
    if (!isExpiry(input.expiresAt)) return "اختر تاريخ انتهاء الحسابات المستوردة.";
    const sql = db();
    const packages = await sql`
      select 1 from packages where id = ${input.packageId} and manager_id = ${input.managerId}`;
    if (packages.length === 0) return "اختر باقة من باقات هذه الشبكة.";
    const names = input.accounts.map((a) => a.username);
    const scoped = await namesScoped();
    const held = await sql<{ username: string; manager_id: number }[]>`
      select username, manager_id::int as manager_id from subscribers
      where username = any(${names}) and (not ${scoped}::boolean or manager_id = ${input.managerId})
      order by (manager_id = ${input.managerId})`;
    const owner = new Map(held.map((h) => [h.username, h.manager_id]));
    const ids: number[] = [];
    await sql.begin(async (tx) => {
      const fresh = input.accounts.filter((a) => !owner.has(a.username));
      for (const part of chunks(fresh, 500)) {
        const saved = await tx<{ id: number }[]>`
          insert into subscribers ${tx(
            part.map((a) => ({
              manager_id: input.managerId,
              package_id: input.packageId,
              service: input.service,
              username: a.username,
              password: a.password,
              first_name: a.name.trim().slice(0, 60) || a.username,
              mobile: a.mobile.trim().slice(0, 30),
              expires_at: a.expiresAt ?? input.expiresAt,
            })),
          )} returning id::int as id`;
        ids.push(...saved.map((r) => r.id));
      }
      counts.added = fresh.length;
      for (const account of input.accounts) {
        const holder = owner.get(account.username);
        if (holder === undefined) continue;
        if (holder !== input.managerId || !input.update) {
          counts.skipped += 1;
          continue;
        }
        const done = await tx<{ id: number }[]>`
          update subscribers
          set password = ${account.password}, package_id = ${input.packageId},
              expires_at = ${account.expiresAt ?? input.expiresAt}
          where username = ${account.username} and manager_id = ${input.managerId}
          returning id::int as id`;
        ids.push(...done.map((r) => r.id));
        counts.updated += 1;
      }
    });
    await clearHistory(
      input.managerId,
      input.accounts.filter((a) => !owner.has(a.username)).map((a) => a.username),
    );
    return { managerId: input.managerId, ids, note: `${counts.added} جديد، ${counts.updated} محدّث` };
  });
  return result.ok ? { ok: true, ...counts } : result;
}
