import { randomInt } from "node:crypto";
import {
  allowedRouterIps,
  batchError,
  canAddSubscriber,
  cardUsed,
  generateCards,
  isoNow,
  isoToday,
  normalizeMac,
  packageError,
  radiusRows,
  speedLabel,
  subscriberError,
  subscriberState,
  type BatchInput,
  type CardBatch,
  type Manager,
  type OpenSession,
  type Package,
  type Plan,
  type ServerState,
  type ServiceType,
  type SessionUser,
  type Subscriber,
} from "@/components/dashboard/rules";
import { readUser } from "./auth.server";
import { db, hasRadius, radiusDb } from "./db.server";
import type { DisconnectResult, SaveResult, UsageResult } from "./platform.types";
import { disconnectSession } from "./routers.server";

type PackageRow = {
  id: number;
  manager_id: number;
  name: string;
  down_mbps: number;
  up_mbps: number;
  valid_minutes: number;
  time_minutes: number;
  server_id: number | null;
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

const PACKAGE_COLUMNS = `id::int as id, manager_id::int as manager_id, name, down_mbps, up_mbps,
  valid_minutes, time_minutes, server_id::int as server_id, price::text as price`;

const SUBSCRIBER_COLUMNS = `s.id::int as id, s.manager_id::int as manager_id,
  s.package_id::int as package_id, s.server_id::int as server_id, s.service, s.username,
  s.password, s.first_name, s.last_name, s.sessions, s.mac, s.expires_at, s.suspended, s.mobile,
  s.address, s.notes, s.static_ip, to_char(s.created_at, 'YYYY-MM-DD') as created_at,
  s.batch_id::int as batch_id, s.lock_mac`;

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
  onlineServerId: null,
  ip: null,
  usedBytes: 0,
  usedSeconds: 0,
  firstUsedAt: null,
});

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
    const names = list.map((s) => s.username);
    const radius = radiusDb();
    const open = await radius<{ username: string; nas: string | null; ip: string | null }[]>`
      select username, host(nasipaddress) as nas, host(framedipaddress) as ip
      from radacct where acctstoptime is null and username = any(${names})`;
    const used = await radius<
      { username: string; bytes: string; seconds: string; first: string | null }[]
    >`
      select username,
             sum(coalesce(acctinputoctets, 0) + coalesce(acctoutputoctets, 0))::text as bytes,
             sum(coalesce(acctsessiontime, 0))::text as seconds,
             to_char(min(acctstarttime) at time zone 'UTC', 'YYYY-MM-DD') as first
      from radacct where username = any(${names}) group by username`;
    const routers = await db()<{ id: number; ip: string }[]>`
      select id::int as id, host(tunnel_ip) as ip from servers
      where ${scope}::bigint is null or manager_id = ${scope}`;
    const routerByIp = new Map(routers.map((r) => [r.ip, r.id]));
    const session = new Map(open.map((o) => [o.username, o]));
    const usage = new Map(used.map((u) => [u.username, u]));
    return list.map((s) => {
      const now = session.get(s.username);
      const total = usage.get(s.username);
      return {
        ...s,
        onlineServerId: now ? (routerByIp.get(now.nas ?? "") ?? s.serverId ?? 0) : null,
        ip: now?.ip ?? null,
        usedBytes: Number(total?.bytes ?? 0),
        usedSeconds: Number(total?.seconds ?? 0),
        firstUsedAt: total?.first ?? null,
      };
    });
  } catch (error) {
    // The panel still opens when radius_db is unreachable; readings stay empty.
    console.error("radius_db readings failed", error);
    return list;
  }
}

/** Packages and subscribers the account may see: one network for a manager. */
export async function loadNetworkData(
  scope: number | null,
): Promise<{ packages: Package[]; subscribers: Subscriber[]; batches: CardBatch[] }> {
  const sql = db();
  const packages = await sql<PackageRow[]>`
    select ${sql.unsafe(PACKAGE_COLUMNS)}
    from packages where ${scope}::bigint is null or manager_id = ${scope} order by id`;
  const batches = await sql<BatchRow[]>`
    select id::int as id, manager_id::int as manager_id, name, package_id::int as package_id,
           price::text as price, to_char(created_at, 'YYYY-MM-DD') as created_at
    from card_batches where ${scope}::bigint is null or manager_id = ${scope} order by id desc`;
  const subscribers = await bindCardDevices(await addReadings(await readSubscribers(scope), scope));
  return { packages: packages.map(toPackage), subscribers, batches: batches.map(toBatch) };
}

/**
 * A card that locks to its first device learns that device from the first session
 * FreeRADIUS recorded for it; from then on RADIUS refuses any other device.
 */
async function bindCardDevices(list: Subscriber[]): Promise<Subscriber[]> {
  const waiting = list.filter((s) => s.lockMac && s.mac === "" && cardUsed(s));
  if (!hasRadius() || waiting.length === 0) return list;
  try {
    const first = await radiusDb()<{ username: string; mac: string }[]>`
      select distinct on (username) username, callingstationid as mac from radacct
      where username = any(${waiting.map((s) => s.username)}) and callingstationid <> ''
      order by username, acctstarttime`;
    const macOf = new Map(first.map((f) => [f.username, normalizeMac(f.mac)]));
    const bound = waiting.filter((s) => macOf.get(s.username));
    if (bound.length === 0) return list;
    const sql = db();
    for (const s of bound) {
      await sql`update subscribers set mac = ${macOf.get(s.username) ?? ""} where id = ${s.id}`;
    }
    for (const managerId of new Set(bound.map((s) => s.managerId))) {
      await syncRadius(managerId, bound.filter((s) => s.managerId === managerId).map((s) => s.id));
    }
    return list.map((s) => (macOf.get(s.username) && s.lockMac && s.mac === "" ? { ...s, mac: macOf.get(s.username) ?? "" } : s));
  } catch (error) {
    console.error("card device binding failed", error);
    return list;
  }
}

const chunks = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

/**
 * Rewrites what FreeRADIUS checks for a network's subscribers (all of them, or only `ids`)
 * and removes the accounts in `removed`. Returns false when radius_db refused.
 */
export async function syncRadius(
  managerId: number,
  ids?: number[],
  removed: string[] = [],
): Promise<boolean> {
  if (!hasRadius()) return true;
  try {
    const sql = db();
    const managers = await sql<{ expires_at: string; suspended: boolean }[]>`
      select to_char(expires_at, 'YYYY-MM-DD') as expires_at, suspended
      from managers where id = ${managerId}`;
    const manager = managers[0];
    const subscribers = manager ? await readSubscribers(managerId, ids) : [];
    const packages = await sql<PackageRow[]>`
      select ${sql.unsafe(PACKAGE_COLUMNS)} from packages where manager_id = ${managerId}`;
    const routers = await sql<RouterRow[]>`
      select id::int as id, host(tunnel_ip) as ip, state from servers
      where manager_id = ${managerId}`;
    const servers = routers.map((r) => ({ id: r.id, ip: r.ip, state: routerState(r.state) }));
    const byId = new Map(packages.map((p) => [p.id, toPackage(p)]));
    const check: { username: string; attribute: string; op: string; value: string }[] = [];
    const reply: typeof check = [];
    for (const sub of subscribers) {
      const pkg = byId.get(sub.packageId);
      const rows = radiusRows(
        sub,
        pkg,
        { expiresAt: manager?.expires_at ?? "1970-01-01", suspended: manager?.suspended ?? true },
        allowedRouterIps(sub, servers, pkg),
        serverOffset,
      );
      for (const row of rows.check) check.push({ username: sub.username, ...row });
      for (const row of rows.reply) reply.push({ username: sub.username, ...row });
    }
    const names = [...subscribers.map((s) => s.username), ...removed];
    await radiusDb().begin(async (tx) => {
      for (const part of chunks(names, 5000)) {
        await tx`delete from radcheck where username = any(${part})`;
        await tx`delete from radreply where username = any(${part})`;
      }
      for (const part of chunks(check, 2000)) await tx`insert into radcheck ${tx(part)}`;
      for (const part of chunks(reply, 2000)) await tx`insert into radreply ${tx(part)}`;
    });
    return true;
  } catch (error) {
    console.error("radius_db sync failed", error);
    return false;
  }
}

const NOT_IN_RADIUS =
  "حُفظ التغيير في اللوحة لكن تعذّرت كتابته في قاعدة الريديس. تأكد أن radius_db تعمل ثم احفظ مرة أخرى.";
const SIGNED_OUT = "انتهت جلسة الدخول. سجّل الدخول من جديد.";
const NOT_YOURS = "هذا السجل ليس من شبكتك.";

type PgError = { code?: string; constraint_name?: string };
const DUPLICATE: Record<string, string> = {
  subscribers_username_key: "اسم المستخدم مستخدم لمشترك آخر. اختر اسماً مختلفاً.",
  packages_manager_id_name_key: "يوجد باقة بهذا الاسم في الشبكة.",
  card_batches_manager_id_name_key: "يوجد دفعة بهذا الاسم في الشبكة.",
};

const mayUse = (user: SessionUser, managerId: number) =>
  user.role === "admin" || user.managerId === managerId;

/** Runs one change for the administration or for the network's own manager. */
async function change(
  action: string,
  run: (user: SessionUser) => Promise<string | { managerId: number; ids?: number[]; removed?: string[] }>,
): Promise<SaveResult> {
  const user = await readUser();
  if (!user) return { ok: false, error: SIGNED_OUT };
  try {
    const done = await run(user);
    if (typeof done === "string") return { ok: false, error: done };
    await db()`insert into audit_log (actor, action, target)
               values (${user.username}, ${action}, ${String(done.managerId)})`;
    const written = await syncRadius(done.managerId, done.ids, done.removed);
    return written ? { ok: true } : { ok: false, error: NOT_IN_RADIUS };
  } catch (error) {
    const pg = error as PgError;
    if (pg.code === "23505") {
      return { ok: false, error: DUPLICATE[pg.constraint_name ?? ""] ?? "القيمة مستخدمة من قبل." };
    }
    if (pg.code === "23503") {
      return { ok: false, error: "لا يمكن حذف باقة عليها مشتركون أو كروت. انقلهم إلى باقة أخرى أولاً." };
    }
    console.error(error);
    return { ok: false, error: "تعذّر الحفظ في قاعدة البيانات. حاول مرة أخرى." };
  }
}

export type PackageInput = Omit<Package, "id"> & { id: number | null };

export const savePackage = (input: PackageInput) =>
  change("package_saved", async (user) => {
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
    return { managerId: input.managerId };
  });

export const deletePackage = (id: number) =>
  change("package_deleted", async (user) => {
    const sql = db();
    const rows = await sql<{ manager_id: number }[]>`
      select manager_id::int as manager_id from packages where id = ${id}`;
    const owner = rows[0]?.manager_id;
    if (owner === undefined) return "هذه الباقة غير موجودة.";
    if (!mayUse(user, owner)) return NOT_YOURS;
    await sql`delete from packages where id = ${id}`;
    return { managerId: owner, ids: [] };
  });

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
> & {
  id: number | null;
};

export const saveSubscriber = (input: SubscriberInput) =>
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
    const row = {
      package_id: input.packageId,
      server_id: input.serverId,
      service: input.service,
      password: input.password,
      first_name: input.firstName.trim(),
      last_name: input.lastName.trim(),
      sessions: input.sessions,
      mac,
      expires_at: input.expiresAt,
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
      return done.length === 0 ? "هذا المشترك غير موجود." : { managerId: input.managerId, ids: [input.id] };
    }
    const block = await newSubscriberBlock(input.managerId);
    if (block) return block;
    const made = await sql<{ id: number }[]>`
      insert into subscribers ${sql({ ...row, manager_id: input.managerId, username: input.username })}
      returning id::int as id`;
    return { managerId: input.managerId, ids: made.map((m) => m.id) };
  });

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
  const counted = await sql<{ n: number }[]>`
    select count(*)::int as n from subscribers
    where manager_id = ${managerId} and batch_id is null and not suspended
      and left(expires_at, 10) >= ${today}`;
  const active = (counted[0]?.n ?? 0) + (await usedCards(managerId, today));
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
    return `وصلت الشبكة إلى حد خطة «${plan?.name ?? ""}» (${plan?.maxActiveSubscribers ?? 0} مشترك نشط). المشتركون الحاليون يكملون، ولا يُضاف مشترك جديد حتى ترقية الخطة.`;
  }
  return null;
}

/** Working cards of the network that someone has connected with: these count as subscribers. */
async function usedCards(managerId: number, today: string): Promise<number> {
  if (!hasRadius()) return 0;
  const cards = await db()<{ username: string }[]>`
    select username from subscribers
    where manager_id = ${managerId} and batch_id is not null and not suspended
      and left(expires_at, 10) >= ${today}`;
  if (cards.length === 0) return 0;
  const used = await radiusDb()<{ n: number }[]>`
    select count(distinct username)::int as n from radacct
    where username = any(${cards.map((c) => c.username)})`;
  return used[0]?.n ?? 0;
}

/** Generates a batch of cards: each card is an account FreeRADIUS accepts at once. */
export const createBatch = (input: BatchInput) =>
  change("batch_created", async (user) => {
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
    // Names are drawn a little wide, then the ones another account holds are dropped.
    const drawn = generateCards({ ...input, count: Math.ceil(input.count * 1.2) + 5 }, () => false, randomInt);
    const held = await sql<{ username: string }[]>`
      select username from subscribers where username = any(${drawn.map((c) => c.username)})`;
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
      }));
      const out: number[] = [];
      for (const part of chunks(rows, 500)) {
        const saved = await tx<{ id: number }[]>`
          insert into subscribers ${tx(part)} returning id::int as id`;
        out.push(...saved.map((r) => r.id));
      }
      return out;
    });
    return { managerId: input.managerId, ids };
  });

export const deleteBatch = (id: number) =>
  change("batch_deleted", async (user) => {
    const sql = db();
    const rows = await sql<{ manager_id: number }[]>`
      select manager_id::int as manager_id from card_batches where id = ${id}`;
    const owner = rows[0]?.manager_id;
    if (owner === undefined) return "هذه الدفعة غير موجودة.";
    if (!mayUse(user, owner)) return NOT_YOURS;
    const cards = await sql<{ username: string }[]>`
      select username from subscribers where batch_id = ${id}`;
    // The cards go with their batch (ON DELETE CASCADE).
    await sql`delete from card_batches where id = ${id}`;
    return { managerId: owner, ids: [], removed: cards.map((c) => c.username) };
  });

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
  if (result.ok && patch.suspended === true) await disconnectSubscribers(ids, "subscribers_stopped");
  return result;
};

const changeSubscribers = (ids: number[], patch: { suspended?: boolean; expiresAt?: string }) =>
  change("subscribers_updated", async (user) => {
    const mine = await owned(user, ids);
    if (typeof mine === "string") return mine;
    const row: Record<string, string | boolean> = {};
    if (patch.suspended !== undefined) row["suspended"] = patch.suspended;
    if (patch.expiresAt !== undefined) row["expires_at"] = patch.expiresAt;
    if (Object.keys(row).length === 0) return "لا يوجد تغيير.";
    const sql = db();
    await sql`update subscribers set ${sql(row)} where id = any(${mine.ids}::bigint[])`;
    return { managerId: mine.managerId, ids: mine.ids };
  });

export const deleteSubscribers = async (ids: number[]) => {
  // The open sessions are read before the accounts go, then ended once RADIUS forgot them.
  const user = await readUser();
  const open = user ? await openSessions(user, ids) : [];
  const result = await removeSubscribers(ids);
  if (result.ok) await endSessions(open);
  return result;
};

type RouterSession = { routerIp: string; secret: string; session: OpenSession };

/** The sessions the accounts in `ids` have open now, each with its router's secret. */
async function openSessions(user: SessionUser, ids: number[]): Promise<RouterSession[]> {
  if (!hasRadius()) return [];
  const mine = await owned(user, ids);
  if (typeof mine === "string") return [];
  const open = await radiusDb()<
    { username: string; nas: string | null; session: string | null; ip: string | null }[]
  >`
    select username, host(nasipaddress) as nas, acctsessionid as session,
           host(framedipaddress) as ip
    from radacct where acctstoptime is null and username = any(${mine.usernames})`;
  if (open.length === 0) return [];
  const routers = await db()<{ ip: string; secret: string }[]>`
    select host(s.tunnel_ip) as ip, c.radius_secret as secret
    from servers s join server_credentials c on c.server_id = s.id
    where s.manager_id = ${mine.managerId}`;
  const secretOf = new Map(routers.map((r) => [r.ip, r.secret]));
  return open.flatMap((o) => {
    const secret = secretOf.get(o.nas ?? "");
    return secret && o.nas
      ? [{ routerIp: o.nas, secret, session: { username: o.username, sessionId: o.session ?? "", ip: o.ip } }]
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
  change("subscribers_deleted", async (user) => {
    const mine = await owned(user, ids);
    if (typeof mine === "string") return mine;
    await db()`delete from subscribers where id = any(${mine.ids}::bigint[])`;
    return { managerId: mine.managerId, ids: [], removed: mine.usernames };
  });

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
  const rows = await sql<(SubscriberRow & { down_mbps: number; up_mbps: number })[]>`
    select ${sql.unsafe(SUBSCRIBER_COLUMNS)}, p.down_mbps, p.up_mbps
    from subscribers s join packages p on p.id = s.package_id where s.username = ${username}`;
  const row = rows[0];
  if (!row || row.password !== password) {
    await sql`insert into audit_log (actor, action, target) values (${username}, 'usage_failed', ${key})`;
    return { ok: false, error: "اسم المستخدم أو كلمة المرور غير صحيحة." };
  }
  const [sub] = await addReadings([toSubscriber(row)], row.manager_id);
  if (!sub) return { ok: false, error: "تعذّرت قراءة الحساب." };
  return {
    ok: true,
    name: `${sub.firstName} ${sub.lastName}`.trim(),
    state: subscriberState(sub, isoNow()),
    speed: speedLabel({ downMbps: row.down_mbps, upMbps: row.up_mbps }),
    usedBytes: sub.usedBytes,
    expiresAt: sub.expiresAt,
  };
}
