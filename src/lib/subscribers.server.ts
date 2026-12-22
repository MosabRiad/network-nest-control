import {
  allowedRouterIps,
  canAddSubscriber,
  isoToday,
  normalizeMac,
  packageError,
  radiusRows,
  speedLabel,
  subscriberError,
  subscriberState,
  type Manager,
  type Package,
  type Plan,
  type ServerState,
  type ServiceType,
  type SessionUser,
  type Subscriber,
} from "@/components/dashboard/rules";
import { readUser } from "./auth.server";
import { db, hasRadius, radiusDb } from "./db.server";
import type { SaveResult, UsageResult } from "./platform.types";

type PackageRow = {
  id: number;
  manager_id: number;
  name: string;
  down_mbps: number;
  up_mbps: number;
  days: number;
  price: string;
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
};
type RouterRow = { id: number; ip: string; state: "accepted" | "pending" | "stopped" };

const toPackage = (row: PackageRow): Package => ({
  id: row.id,
  managerId: row.manager_id,
  name: row.name,
  downMbps: row.down_mbps,
  upMbps: row.up_mbps,
  days: row.days,
  price: Number(row.price),
});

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
  onlineServerId: null,
  ip: null,
  usedBytes: 0,
});

const routerState = (state: RouterRow["state"]): ServerState =>
  state === "stopped" ? "موقوف" : state === "pending" ? "بانتظار الربط" : "مقبول";

async function readSubscribers(scope: number | null, ids?: number[]): Promise<Subscriber[]> {
  const rows = await db()<SubscriberRow[]>`
    select id::int as id, manager_id::int as manager_id, package_id::int as package_id,
           server_id::int as server_id, service, username, password, first_name, last_name,
           sessions, mac, to_char(expires_at, 'YYYY-MM-DD') as expires_at, suspended, mobile,
           address, notes
    from subscribers
    where (${scope}::bigint is null or manager_id = ${scope})
      and (${ids ?? null}::bigint[] is null or id = any(${ids ?? null}::bigint[]))
    order by id desc`;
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
    const used = await radius<{ username: string; bytes: string }[]>`
      select username,
             sum(coalesce(acctinputoctets, 0) + coalesce(acctoutputoctets, 0))::text as bytes
      from radacct where username = any(${names}) group by username`;
    const routers = await db()<{ id: number; ip: string }[]>`
      select id::int as id, host(tunnel_ip) as ip from servers
      where ${scope}::bigint is null or manager_id = ${scope}`;
    const routerByIp = new Map(routers.map((r) => [r.ip, r.id]));
    const session = new Map(open.map((o) => [o.username, o]));
    const bytes = new Map(used.map((u) => [u.username, Number(u.bytes)]));
    return list.map((s) => {
      const now = session.get(s.username);
      return {
        ...s,
        onlineServerId: now ? (routerByIp.get(now.nas ?? "") ?? s.serverId ?? 0) : null,
        ip: now?.ip ?? null,
        usedBytes: bytes.get(s.username) ?? 0,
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
): Promise<{ packages: Package[]; subscribers: Subscriber[] }> {
  const packages = await db()<PackageRow[]>`
    select id::int as id, manager_id::int as manager_id, name, down_mbps, up_mbps, days,
           price::text as price
    from packages where ${scope}::bigint is null or manager_id = ${scope} order by id`;
  const subscribers = await addReadings(await readSubscribers(scope), scope);
  return { packages: packages.map(toPackage), subscribers };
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
      select id::int as id, manager_id::int as manager_id, name, down_mbps, up_mbps, days,
             price::text as price
      from packages where manager_id = ${managerId}`;
    const routers = await sql<RouterRow[]>`
      select id::int as id, host(tunnel_ip) as ip, state from servers
      where manager_id = ${managerId}`;
    const servers = routers.map((r) => ({ id: r.id, ip: r.ip, state: routerState(r.state) }));
    const byId = new Map(packages.map((p) => [p.id, toPackage(p)]));
    const check: { username: string; attribute: string; op: string; value: string }[] = [];
    const reply: typeof check = [];
    for (const sub of subscribers) {
      const rows = radiusRows(
        sub,
        byId.get(sub.packageId),
        { expiresAt: manager?.expires_at ?? "1970-01-01", suspended: manager?.suspended ?? true },
        allowedRouterIps(sub, servers),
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
      return { ok: false, error: "لا يمكن حذف باقة عليها مشتركون. انقلهم إلى باقة أخرى أولاً." };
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
    if (input.id === null) {
      await sql`
        insert into packages (manager_id, name, down_mbps, up_mbps, days, price)
        values (${input.managerId}, ${input.name}, ${input.downMbps}, ${input.upMbps},
                ${input.days}, ${input.price})`;
    } else {
      const done = await sql`
        update packages set name = ${input.name}, down_mbps = ${input.downMbps},
               up_mbps = ${input.upMbps}, days = ${input.days}, price = ${input.price}
        where id = ${input.id} and manager_id = ${input.managerId} returning id`;
      if (done.length === 0) return "هذه الباقة غير موجودة.";
    }
    // A changed speed reaches every subscriber of the package.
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

export type SubscriberInput = Omit<Subscriber, "id" | "onlineServerId" | "ip" | "usedBytes"> & {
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
    where manager_id = ${managerId} and not suspended and expires_at >= ${today}`;
  const active = counted[0]?.n ?? 0;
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

export const patchSubscribers = (ids: number[], patch: { suspended?: boolean; expiresAt?: string }) =>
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

export const deleteSubscribers = (ids: number[]) =>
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
    select s.id::int as id, s.manager_id::int as manager_id, s.package_id::int as package_id,
           s.server_id::int as server_id, s.service, s.username, s.password, s.first_name,
           s.last_name, s.sessions, s.mac, to_char(s.expires_at, 'YYYY-MM-DD') as expires_at,
           s.suspended, s.mobile, s.address, s.notes, p.down_mbps, p.up_mbps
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
    state: subscriberState(sub, isoToday()),
    speed: speedLabel({ downMbps: row.down_mbps, upMbps: row.up_mbps }),
    usedBytes: sub.usedBytes,
    expiresAt: sub.expiresAt,
  };
}
