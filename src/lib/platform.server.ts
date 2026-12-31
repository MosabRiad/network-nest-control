import { demoSettings, type PlatformSettings } from "@/components/dashboard/data";
import {
  combineBackupTables,
  DEFAULT_RESTORE,
  type RestoreOptions,
  BACKUP_APP,
  BACKUP_TABLES,
  BACKUP_VERSION,
  NEW_SERVER,
  RESTORE_WORD,
  backupError,
  generateCommunity,
  generateCredentials,
  isoToday,
  planAllows,
  routerSyncReason,
  serverLimitError,
  subdomainError,
  usernameError,
  type BackupFile,
  type Credentials,
  type DeletedServer,
  type LogEntry,
  type Manager,
  type Plan,
  type Server,
  type ServerState,
  type SessionUser,
  networkSettingsError,
  type NetworkSettings,
  ACTIVITY_KEEP,
  OWNER_ACTIONS,
  activityActor,
  formatLicense,
} from "@/components/dashboard/rules";
import { endSession, readUser, requestIsAdmin, requestLabel, startSession } from "./auth.server";
import { db, hasRadius, radiusDb } from "./db.server";
import { loadDesigns } from "./designs.server";
import { hashPassword, verifyPassword } from "./password.server";
import type {
  BackupResult,
  CredentialsResult,
  LogResult,
  PlatformData,
  SaveResult,
  SignInResult,
} from "./platform.types";
import { controlTunnel, routerReading, syncRouter } from "./routers.server";
import { loadNetworkData, namer, syncRadius } from "./subscribers.server";

type ManagerRow = {
  id: number;
  name: string;
  username: string;
  network: string;
  subdomain: string;
  plan_id: string;
  expires_at: string;
  suspended: boolean;
  idle_minutes: number;
  end_hour: number | null;
  card_delete_days: number;
  card_quota_delete_days: number;
  purge_history: boolean;
  license_no: string | null;
  created_at: string;
};
const MANAGER_COLUMNS = `id::int as id, name, username, network, subdomain, plan_id,
  to_char(expires_at, 'YYYY-MM-DD') as expires_at, suspended, idle_minutes,
  end_hour::int as end_hour, card_delete_days, card_quota_delete_days, purge_history,
  license_no, to_char(created_at, 'YYYY-MM-DD') as created_at`;
type ServerRow = {
  id: number;
  manager_id: number;
  name: string;
  ip: string;
  routeros: Server["routeros"];
  tunnel: Server["tunnel"];
  model: string;
  api_port: number;
  state: "accepted" | "pending" | "stopped";
  created_by: string;
  api_enabled: boolean;
  snmp_enabled: boolean;
  snmp_community: string;
  synced: boolean;
  sync_error: string;
};
const SERVER_COLUMNS = `id::int as id, manager_id::int as manager_id, name, host(tunnel_ip) as ip,
  routeros, tunnel, model, api_port, state, created_by, api_enabled, snmp_enabled, snmp_community,
  synced_at is not null as synced, sync_error`;
type PlanRow = {
  id: string;
  name: string;
  max_active_subscribers: number;
  max_servers: number;
  block_new_at_limit: boolean;
  permissions: Plan["permissions"] | null;
};
const PLAN_COLUMNS = "id, name, max_active_subscribers, max_servers, block_new_at_limit, permissions";

const STATE_LABEL: Record<ServerRow["state"], ServerState> = {
  accepted: "مقبول",
  pending: "بانتظار الربط",
  stopped: "موقوف",
};
const STATE_KEY: Record<ServerState, ServerRow["state"]> = {
  مقبول: "accepted",
  "بانتظار الربط": "pending",
  موقوف: "stopped",
};

const toPlan = (row: PlanRow): Plan => ({
  id: row.id,
  name: row.name,
  maxActiveSubscribers: row.max_active_subscribers,
  maxServers: row.max_servers,
  blockNewAtLimit: row.block_new_at_limit,
  permissions: row.permissions ?? {},
});

const toManager = (row: ManagerRow): Manager => ({
  id: row.id,
  name: row.name,
  username: row.username,
  network: row.network,
  subdomain: row.subdomain,
  planId: row.plan_id,
  expiresAt: row.expires_at,
  suspended: row.suspended,
  idleMinutes: row.idle_minutes,
  endHour: row.end_hour,
  cardDeleteDays: row.card_delete_days,
  cardQuotaDeleteDays: row.card_quota_delete_days,
  purgeHistory: row.purge_history,
  ...(row.license_no ? { licenseNo: row.license_no } : {}),
  createdAt: row.created_at,
});

/** A licence number is drawn once per network and never changes afterwards. */
async function drawLicense(): Promise<string> {
  const { randomBytes } = await import("node:crypto");
  return formatLicense(randomBytes(6).toString("hex"));
}

/** Networks restored from an older file get the licence number they lack. */
async function fillLicenses(): Promise<void> {
  const sql = db();
  const rows = await sql<{ id: number }[]>`select id::int as id from managers where license_no is null`;
  for (const row of rows) {
    await sql`update managers set license_no = ${await drawLicense()} where id = ${row.id} and license_no is null`;
  }
}

// Subscriber counts are filled in by the panel from the subscriber list. Router readings come
// from the router API, which is not read yet: they stay at zero instead of invented numbers.
const toServer = (row: ServerRow): Server => ({
  id: row.id,
  name: row.name,
  ip: row.ip,
  managerId: row.manager_id,
  routeros: row.routeros,
  tunnel: row.tunnel,
  model: row.model,
  apiPort: row.api_port,
  state: STATE_LABEL[row.state],
  createdBy: row.created_by,
  ...NEW_SERVER,
  apiEnabled: row.api_enabled,
  snmpEnabled: row.snmp_enabled,
  snmpCommunity: row.snmp_community,
  synced: row.synced,
  syncError: row.sync_error,
});

async function loadSettings(): Promise<PlatformSettings> {
  const rows = await db()<{ value: Partial<PlatformSettings> }[]>`
    select value from settings where key = 'panel'`;
  return { ...demoSettings, ...(rows[0]?.value ?? {}) };
}

/** Records the account may see: everything for the administration, one network for a manager. */
export async function loadData(user: SessionUser): Promise<PlatformData | null> {
  const sql = db();
  const scope = user.role === "manager" ? user.managerId : null;
  const readManagers = () => sql<ManagerRow[]>`
    select ${sql.unsafe(MANAGER_COLUMNS)}
    from managers where ${scope}::bigint is null or id = ${scope} order by id`;
  let managers = await readManagers();
  // A network that came without a licence number (an older record) gets its own, once.
  if (managers.some((m) => !m.license_no)) {
    await fillLicenses();
    managers = await readManagers();
  }
  if (scope !== null && managers.length === 0) return null;
  let servers: ServerRow[] = await sql<ServerRow[]>`
    select ${sql.unsafe(SERVER_COLUMNS)}
    from servers where ${scope}::bigint is null or manager_id = ${scope} order by id`;
  const deleted =
    scope === null
      ? await sql<DeletedServer[]>`
          select id::int as id, name, tunnel_ip as ip, manager_name as "managerName",
                 deleted_by as "deletedBy", to_char(deleted_at, 'YYYY-MM-DD') as "deletedAt"
          from deleted_servers order by record_id desc limit 200`
      : [];
  const planId = scope === null ? null : (managers[0]?.plan_id ?? "");
  const plans = await sql<PlanRow[]>`
    select ${sql.unsafe(PLAN_COLUMNS)}
    from plans where ${planId}::text is null or id = ${planId} order by max_active_subscribers, id`;
  if (!planAllows(user, plans[0] ? toPlan(plans[0]) : undefined, "nas")) servers = [];
  const settings = await loadSettings();
  const readings: Server[] = [];
  // Probe no more than four routers at once, per request, with a short timeout.
  for (let offset = 0; offset < servers.length; offset += 4) {
    readings.push(...(await Promise.all(servers.slice(offset, offset + 4).map((row) => routerReading(toServer(row))))));
  }
  return {
    plans: plans.map(toPlan),
    managers: managers.map(toManager),
    servers: readings,
    deletedServers: [...deleted],
    ...(await loadNetworkData(scope)),
    designs: await loadDesigns(scope),
    // The tunnel key is the administration's; a manager never receives it.
    settings: scope === null ? settings : { ...settings, ipsecSecret: "" },
  };
}

export async function networkName(label: string): Promise<string | null> {
  const rows = await db()<{ network: string }[]>`
    select network from managers where subdomain = ${label}`;
  return rows[0]?.network ?? null;
}

async function audit(actor: string, action: string, target: string): Promise<void> {
  await db()`insert into audit_log (actor, action, target) values (${actor}, ${action}, ${target})`;
}

const BAD_LOGIN = "اسم المستخدم أو كلمة المرور غير صحيحة.";

export async function signIn(username: string, password: string): Promise<SignInResult> {
  const sql = db();
  const label = requestLabel();
  // The public main domain has no sign-in: the administration has its own address.
  if (!label && !requestIsAdmin()) {
    return { ok: false, error: "تسجيل الدخول غير متاح من هذا العنوان. افتح رابط الإدارة أو رابط شبكتك." };
  }
  const name = username.trim().toLowerCase();
  const key = `${label ?? "@"}:${name}`;
  const settings = await loadSettings();
  const failed = await sql<{ n: number }[]>`
    select count(*)::int as n from audit_log
    where action = 'login_failed' and target = ${key} and at > now() - interval '15 minutes'`;
  if ((failed[0]?.n ?? 0) >= Math.max(1, settings.lockAfterAttempts)) {
    return { ok: false, error: "محاولات كثيرة خاطئة. حاول مرة أخرى بعد 15 دقيقة." };
  }
  let user: SessionUser | null = null;
  let hash: string | null = null;
  if (label) {
    const rows = await sql<{ id: number; password_hash: string | null }[]>`
      select id::int as id, password_hash from managers
      where subdomain = ${label} and username = ${name}`;
    const row = rows[0];
    if (row) {
      hash = row.password_hash;
      user = { role: "manager", username: name, managerId: row.id, subdomain: label };
    }
  } else {
    const rows = await sql<{ password_hash: string }[]>`
      select password_hash from admins where username = ${name}`;
    const row = rows[0];
    if (row) {
      hash = row.password_hash;
      user = { role: "admin", username: name };
    }
  }
  if (!user || !(await verifyPassword(password, hash))) {
    await audit(name, "login_failed", key);
    return { ok: false, error: BAD_LOGIN };
  }
  await startSession(user);
  await audit(name, "login", key);
  return { ok: true, role: user.role };
}

type PgError = { code?: string; constraint_name?: string };

const DUPLICATE: Record<string, string> = {
  managers_username_key: "اسم المستخدم مستخدم لمدير آخر.",
  managers_subdomain_key: "هذا الدومين الفرعي مستخدم لشبكة أخرى.",
  managers_pkey: "تغيّرت قائمة المدراء، حُدّثت الصفحة. أعد المحاولة.",
  servers_name_key: "اسم السيرفر مستخدم لسيرفر آخر.",
  servers_pkey: "تغيّرت قائمة السيرفرات، حُدّثت الصفحة. أعد المحاولة.",
  servers_tunnel_ip_key: "تغيّرت قائمة السيرفرات، حُدّثت الصفحة. أعد المحاولة.",
};

/** Runs one change as the administration and turns database refusals into Arabic messages. */
async function asAdmin(
  action: string,
  target: string,
  run: () => Promise<string | undefined | void>,
): Promise<SaveResult> {
  const user = await readUser();
  if (user?.role !== "admin") {
    return { ok: false, error: "انتهت جلسة الدخول. سجّل الدخول من جديد." };
  }
  try {
    const problem = await run();
    if (problem) return { ok: false, error: problem };
    await audit(user.username, action, target);
    return { ok: true };
  } catch (error) {
    const pg = error as PgError;
    if (pg.code === "23505") {
      return { ok: false, error: DUPLICATE[pg.constraint_name ?? ""] ?? "القيمة مستخدمة من قبل." };
    }
    if (pg.code === "23503") {
      return { ok: false, error: "السجل مرتبط بسجلات أخرى أو يشير إلى سجل غير موجود." };
    }
    console.error(error);
    return { ok: false, error: "تعذّر الحفظ في قاعدة البيانات. حاول مرة أخرى." };
  }
}

/**
 * A change to a network's account or routers changes who FreeRADIUS lets in, so the
 * network's subscribers are written to radius_db again.
 */
async function thenSync(result: SaveResult, managerId: number | undefined): Promise<SaveResult> {
  if (!result.ok || managerId === undefined || (await syncRadius(managerId))) return result;
  return { ok: false, error: "حُفظ التغيير لكن تعذّر تحديث قاعدة RADIUS لمشتركي الشبكة." };
}

async function labelProblem(label: string, selfId?: number): Promise<string | null> {
  const taken = await db()<{ id: number; subdomain: string }[]>`
    select id::int as id, subdomain from managers`;
  return subdomainError(label, taken, selfId);
}

export type ManagerInput = Omit<Manager, "suspended"> & { password: string };

export const createManager = (input: ManagerInput) =>
  asAdmin("manager_created", input.username, async () => {
    const problem = await labelProblem(input.subdomain);
    if (problem) return problem;
    if (input.expiresAt < isoToday()) return "تاريخ الانتهاء يجب أن يكون اليوم أو بعده.";
    const hash = await hashPassword(input.password);
    const sql = db();
    await sql`
      insert into managers (id, name, username, password_hash, network, subdomain, plan_id,
                            expires_at, license_no)
      values (${input.id}, ${input.name}, ${input.username}, ${hash}, ${input.network},
              ${input.subdomain}, ${input.planId}, ${input.expiresAt}, ${await drawLicense()})`;
    await sql`select setval(pg_get_serial_sequence('managers', 'id'), (select max(id) from managers))`;
    return undefined;
  });

export type ManagerPatch = {
  username?: string;
  planId?: string;
  expiresAt?: string;
  suspended?: boolean;
  subdomain?: string;
  password?: string;
};

export const updateManager = async (id: number, patch: ManagerPatch) => thenSync(await changeManager(id, patch), id);

const changeManager = (id: number, patch: ManagerPatch) =>
  asAdmin("manager_updated", String(id), async () => {
    const row: Record<string, string | boolean> = {};
    if (patch.username !== undefined) {
      const taken = await db()<{ id: number; username: string }[]>`
        select id::int as id, username from managers`;
      const problem = usernameError(patch.username, taken, id);
      if (problem) return problem;
      const old = taken.find((m) => m.id === id)?.username ?? "";
      if (old !== patch.username) {
        row["username"] = patch.username;
        // The log keeps who the account was: "old → new".
        await audit(old, "manager_renamed", `${old} → ${patch.username}`);
      }
    }
    if (patch.subdomain !== undefined) {
      const problem = await labelProblem(patch.subdomain, id);
      if (problem) return problem;
      row["subdomain"] = patch.subdomain;
    }
    if (patch.planId !== undefined) row["plan_id"] = patch.planId;
    if (patch.expiresAt !== undefined) row["expires_at"] = patch.expiresAt;
    if (patch.suspended !== undefined) row["suspended"] = patch.suspended;
    if (patch.password !== undefined) row["password_hash"] = await hashPassword(patch.password);
    if (Object.keys(row).length === 0) return undefined;
    const sql = db();
    const done = await sql`update managers set ${sql(row)} where id = ${id} returning id`;
    return done.length === 0 ? "هذا المدير غير موجود." : undefined;
  });

export type ServerInput = Pick<
  Server,
  "id" | "managerId" | "name" | "ip" | "routeros" | "tunnel" | "model" | "apiPort" | "apiEnabled" | "snmpEnabled"
> & {
  /** The administration chose to pass the plan's server limit for this router. */
  overLimit: boolean;
};

/** Routers take addresses from 10.143.11.2 up; 10.143.0.x belongs to the server and the administration. */
function validTunnelIp(ip: string): boolean {
  const match = /^10\.143\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  const third = Number(match?.[1]);
  const fourth = Number(match?.[2]);
  return third >= 11 && third <= 254 && fourth >= 2 && fourth <= 254;
}

export const createServer = async (input: ServerInput) => {
  const saved = await thenSync(await addServer(input), input.managerId);
  if (!saved.ok) return saved;
  // The router's keys are drawn now and its account is opened on this server at once.
  const keys = await serverCredentials(input.id, false);
  if (!keys.ok) return keys;
  const problem = await registerRouter(input.id);
  return problem
    ? {
        ok: false as const,
        error: `أُضيف السيرفر في اللوحة، لكنه لم يُسجَّل على الخادم. ${problem}`,
      }
    : saved;
};

/**
 * Opens (or refreshes) one router's tunnel account and RADIUS secret on this VPS and records
 * whether it worked. Returns the Arabic reason it failed, or null.
 */
async function registerRouter(id: number): Promise<string | null> {
  const sql = db();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${id}::bigint)`;
    const rows = await tx<
      { ip: string; state: string }[]
    >`select host(tunnel_ip) as ip, state from servers where id = ${id}`;
    const row = rows[0];
    if (!row) return "هذا السيرفر غير موجود.";
    if (row.state === "stopped") return "السيرفر موقوف. فعّله قبل إعادة المزامنة.";
    const done = await syncRouter(row.ip, "add");
    const reason = done.ok ? "" : routerSyncReason(done.output);
    if (!done.ok) console.error("router sync failed", done.output);
    await tx`update servers set synced_at = ${done.ok ? tx`now()` : null}, sync_error = ${reason} where id = ${id}`;
    return done.ok ? null : reason;
  });
}

/** «إعادة المزامنة»: registers the router on the VPS again from its saved keys. */
export const resyncServer = (id: number) =>
  asAdmin("server_synced", String(id), async () => {
    const keys = await serverCredentials(id, false);
    if (!keys.ok) return keys.error;
    return (await registerRouter(id)) ?? undefined;
  });

const addServer = (input: ServerInput) =>
  asAdmin("server_created", input.name, async () => {
    if (!validTunnelIp(input.ip)) return "عنوان VPN خارج نطاق عناوين السيرفرات.";
    const sql = db();
    const managers = await sql<ManagerRow[]>`
      select ${sql.unsafe(MANAGER_COLUMNS)} from managers where id = ${input.managerId}`;
    const manager = managers[0];
    if (!manager) return "اختر المدير الذي يتبع له السيرفر.";
    const plans = await sql<PlanRow[]>`
      select ${sql.unsafe(PLAN_COLUMNS)} from plans where id = ${manager.plan_id}`;
    const plan = plans[0] ? toPlan(plans[0]) : undefined;
    const owned = await sql<{ n: number }[]>`
      select count(*)::int as n from servers where manager_id = ${input.managerId}`;
    const current = Array.from({ length: owned[0]?.n ?? 0 }, () => ({ managerId: manager.id }));
    const refusal = serverLimitError(toManager(manager), plan, current, input.overLimit);
    if (refusal) return refusal;
    await sql`
      insert into servers (id, manager_id, name, tunnel_ip, routeros, tunnel, model, api_port,
                           api_enabled, snmp_enabled, snmp_community)
      values (${input.id}, ${input.managerId}, ${input.name}, ${input.ip}, ${input.routeros},
              ${input.tunnel}, ${input.model}, ${input.apiPort}, ${input.apiEnabled},
              ${input.snmpEnabled}, ${input.snmpEnabled ? generateCommunity() : ""})`;
    return undefined;
  });

export const updateServerState = async (id: number, state: ServerState) => {
  let managerId: number | undefined;
  const result = await asAdmin("server_state", String(id), async () => {
    const sql = db();
    const rows = await sql<{ manager_id: number; ip: string; tunnel: string }[]>`
      select manager_id::int as manager_id, host(tunnel_ip) as ip, tunnel from servers where id = ${id}`;
    const row = rows[0];
    if (!row) return "هذا السيرفر غير موجود.";
    if (row.tunnel !== "l2tp") return "التحكم بقطع النفق متاح حالياً لسيرفرات L2TP فقط.";
    try {
      await controlTunnel(row.ip, state === "مقبول");
    } catch {
      return "تعذّر تغيير النفق. تأكد من تثبيت أمر التحكم وصلاحياته على الخادم؛ لم تتغير حالة السيرفر.";
    }
    await sql`update servers set state = ${STATE_KEY[state]} where id = ${id}`;
    managerId = row.manager_id;
    return undefined;
  });
  return thenSync(result, managerId);
};

/**
 * Deletes a router for good: its tunnel account and RADIUS secret leave the VPS first, then
 * its row and keys leave the panel, so its address and name are free for another router.
 */
export const deleteServer = async (id: number) => {
  let managerId: number | undefined;
  const user = await readUser();
  const result = await asAdmin("server_deleted", String(id), async () => {
    const sql = db();
    return sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${id}::bigint)`;
      const rows = await tx<{ manager_id: number; name: string; ip: string; manager: string }[]>`
        select s.manager_id::int as manager_id, s.name, host(s.tunnel_ip) as ip, m.name as manager
        from servers s join managers m on m.id = s.manager_id where s.id = ${id}`;
      const row = rows[0];
      if (!row) return "هذا السيرفر غير موجود.";
      const removed = await syncRouter(row.ip, "remove");
      if (!removed.ok) {
        console.error("router removal failed", removed.output);
        return `لم يُحذف السيرفر لأن حسابه لم يُحذف من الخادم. ${routerSyncReason(removed.output)}`;
      }
      await tx`delete from server_credentials where server_id = ${id}`;
      await tx`delete from servers where id = ${id}`;
      await tx`insert into deleted_servers (id, name, tunnel_ip, manager_name, deleted_by)
        values (${id}, ${row.name}, ${row.ip}, ${row.manager}, ${user?.username ?? "admin"})`;
      managerId = row.manager_id;
      return undefined;
    });
  });
  return thenSync(result, managerId);
};

type CredentialRow = {
  vpn_user: string;
  vpn_password: string;
  radius_secret: string;
  api_user: string;
  api_password: string;
};

const toCredentials = (row: CredentialRow): Credentials => ({
  vpnUser: row.vpn_user,
  vpnPassword: row.vpn_password,
  radiusSecret: row.radius_secret,
  apiUser: row.api_user,
  apiPassword: row.api_password,
});

/**
 * The secrets a router's script and its VPS command share. They are drawn once and stay
 * the same every time the script is opened, until the administration renews them, so the
 * two sides can never come from different openings.
 */
export async function serverCredentials(id: number, renew: boolean): Promise<CredentialsResult> {
  const user = await readUser();
  if (user?.role !== "admin") {
    return { ok: false, error: "انتهت جلسة الدخول. سجّل الدخول من جديد." };
  }
  try {
    const sql = db();
    const fresh = generateCredentials();
    const values = sql`(${id}, ${fresh.vpnUser}, ${fresh.vpnPassword}, ${fresh.radiusSecret},
                        ${fresh.apiUser}, ${fresh.apiPassword})`;
    if (renew) {
      await sql`
        insert into server_credentials
          (server_id, vpn_user, vpn_password, radius_secret, api_user, api_password)
        values ${values}
        on conflict (server_id) do update set vpn_user = excluded.vpn_user,
          vpn_password = excluded.vpn_password, radius_secret = excluded.radius_secret,
          api_user = excluded.api_user, api_password = excluded.api_password,
          updated_at = now()`;
      await audit(user.username, "server_keys_renewed", String(id));
      // The server side follows the new keys at once; the router needs its script again.
      await registerRouter(id);
    } else {
      // Two openings at once keep the row that was written first.
      await sql`
        insert into server_credentials
          (server_id, vpn_user, vpn_password, radius_secret, api_user, api_password)
        values ${values}
        on conflict (server_id) do nothing`;
    }
    const rows = await sql<CredentialRow[]>`
      select vpn_user, vpn_password, radius_secret, api_user, api_password
      from server_credentials where server_id = ${id}`;
    const row = rows[0];
    if (!row) return { ok: false, error: "تعذّر تجهيز مفاتيح السيرفر. حاول مرة أخرى." };
    return { ok: true, cred: toCredentials(row) };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "تعذّر تجهيز مفاتيح السيرفر. حاول مرة أخرى." };
  }
}

export const savePlan = (plan: Plan) =>
  asAdmin("plan_saved", plan.id, async () => {
    const sql = db();
    await sql`
      insert into plans (id, name, max_active_subscribers, max_servers, block_new_at_limit,
                         permissions)
      values (${plan.id}, ${plan.name}, ${plan.maxActiveSubscribers}, ${plan.maxServers},
              ${plan.blockNewAtLimit}, ${sql.json(plan.permissions ?? {})})
      on conflict (id) do update set name = excluded.name,
        max_active_subscribers = excluded.max_active_subscribers,
        max_servers = excluded.max_servers, block_new_at_limit = excluded.block_new_at_limit,
        permissions = excluded.permissions`;
  });

/** Only the signed-in network owner may change its own idle policy. */
export async function saveNetworkSettings(input: NetworkSettings): Promise<SaveResult> {
  const user = await readUser();
  if (user?.role !== "manager") return { ok: false, error: SIGNED_OUT };
  const problem = networkSettingsError(input);
  if (problem) return { ok: false, error: problem };
  try {
    const changed = await db()`update managers set idle_minutes = ${input.idleMinutes},
        end_hour = ${input.endHour}, card_delete_days = ${input.cardDeleteDays},
        card_quota_delete_days = ${input.cardQuotaDeleteDays},
        purge_history = ${input.purgeHistory}
      where id = ${user.managerId} returning id`;
    if (changed.length === 0) return { ok: false, error: "الشبكة غير موجودة." };
    await audit(user.username, "settings_saved", String(user.managerId));
    return thenSync({ ok: true }, user.managerId);
  } catch (error) {
    console.error("network settings failed", error);
    return { ok: false, error: "تعذّر حفظ إعدادات الشبكة." };
  }
}

export const saveSettings = (settings: PlatformSettings) =>
  asAdmin("settings_saved", "panel", async () => {
    const sql = db();
    await sql`
      insert into settings (key, value) values ('panel', ${sql.json(settings)})
      on conflict (key) do update set value = excluded.value`;
  });

export async function signOut(): Promise<void> {
  await endSession();
}

const SIGNED_OUT = "انتهت جلسة الدخول. سجّل الدخول من جديد.";

/** The last operations, newest first, for the administration. */
export async function readLog(): Promise<LogResult> {
  const user = await readUser();
  if (user?.role !== "admin") return { ok: false, error: SIGNED_OUT };
  const rows = await db()<LogEntry[]>`
    select a.id::int as id, to_char(a.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as at,
           a.actor, a.action,
           coalesce(nullif(concat_ws(' — ', m.network, a.details->>'note'), ''), a.target, '') as target
    from audit_log a left join managers m on m.id::text = a.target
    order by a.id desc limit 400`;
  return { ok: true, entries: [...rows] };
}

/** The last operations on one network, newest first, for its own manager only. */
export async function readNetworkLog(): Promise<LogResult> {
  const user = await readUser();
  if (user?.role !== "manager") return { ok: false, error: SIGNED_OUT };
  const own = String(user.managerId);
  const login = `${user.subdomain}:${user.username}`;
  // The network keeps its latest operations only; older ones leave the database.
  await db()`
    delete from audit_log where id in (
      select a.id from audit_log a
      where a.action = any(${[...OWNER_ACTIONS]})
        and (a.target = ${own} or a.target like ${`${own}:%`}
             or (a.action = 'login' and a.target = ${login}))
      order by a.id desc offset ${ACTIVITY_KEEP})`;
  const rows = await db()<LogEntry[]>`
    select a.id::int as id, to_char(a.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as at,
           a.actor, a.action,
           case when a.action = 'cards_deleted' then split_part(a.target, ':', 2) || ' كرت'
                else coalesce(a.details->>'note', '') end as target
    from audit_log a
    where a.action = any(${[...OWNER_ACTIONS]})
      and (a.target = ${own} or a.target like ${`${own}:%`}
           or (a.action = 'login' and a.target = ${`${user.subdomain}:${user.username}`}))
    order by a.id desc limit ${ACTIVITY_KEEP}`;
  return {
    ok: true,
    entries: rows.map((row) => ({ ...row, actor: activityActor(row.actor, user.username) })),
  };
}

/** Tables whose numbers come from a counter that must continue after a restore. */
const COUNTERS: [table: string, column: string][] = [
  ["managers", "id"],
  ["packages", "id"],
  ["card_batches", "id"],
  ["subscribers", "id"],
  ["card_designs", "id"],
  ["deleted_servers", "record_id"],
];

/** Every record of the platform as one file. Sign-in accounts of the administration stay out. */
export async function exportBackup(): Promise<BackupResult> {
  const user = await readUser();
  if (user?.role !== "admin") return { ok: false, error: SIGNED_OUT };
  try {
    const sql = db();
    const tables: BackupFile["tables"] = {};
    await sql.begin("isolation level repeatable read read only", async (tx) => {
      for (const name of BACKUP_TABLES) {
        const rows = await tx<{ row: unknown }[]>`select to_jsonb(t) as row from ${tx(name)} t`;
        tables[name] = rows.map((r) => r.row);
      }
    });
    await audit(user.username, "backup_exported", "platform_db");
    return {
      ok: true,
      json: JSON.stringify({
        app: BACKUP_APP,
        version: BACKUP_VERSION,
        kind: "database",
        exportedAt: new Date().toISOString(),
        tables,
      }),
    };
  } catch (error) {
    console.error("backup failed", error);
    return { ok: false, error: "تعذّر تجهيز النسخة الاحتياطية من قاعدة البيانات." };
  }
}

/**
 * Replaces every record of the platform with the ones in `file`, in one transaction: a file
 * that does not fit leaves everything as it was. FreeRADIUS is then rewritten from the result.
 */
export async function restoreBackup(file: unknown, word: string, options: RestoreOptions = DEFAULT_RESTORE): Promise<SaveResult> {
  const user = await readUser();
  if (user?.role !== "admin") return { ok: false, error: SIGNED_OUT };
  if (word !== RESTORE_WORD) return { ok: false, error: `اكتب ${RESTORE_WORD} لتأكيد الاستعادة.` };
  const problem = backupError(file, "database");
  if (problem) return { ok: false, error: problem };
  const tables = (file as BackupFile).tables;
  const sql = db();
  let committed = false;
  try {
    const key = await namer();
    const before = (
      await sql<{ manager_id: number; username: string }[]>`
        select manager_id::int as manager_id, username from subscribers`
    ).map((b) => ({ username: key(b.manager_id, b.username) }));
    const oldRouters = await sql<{ ip: string }[]>`select host(tunnel_ip) as ip from servers`;
    await sql.begin(async (tx) => {
      await tx`lock table ${tx([...BACKUP_TABLES])} in access exclusive mode`;
      const current: BackupFile["tables"] = {};
      for (const name of BACKUP_TABLES) {
        current[name] = (await tx<{ row: unknown }[]>`select to_jsonb(t) as row from ${tx(name)} t`).map((r) => r.row);
      }
      const { storeBackup } = await import("./backup-catalogue.server");
      await storeBackup(JSON.stringify({ app: BACKUP_APP, version: BACKUP_VERSION, kind: "database", exportedAt: new Date().toISOString(), tables: current }), true);
      const ready = combineBackupTables(current, tables, options);
      await tx`truncate ${tx([...BACKUP_TABLES].reverse())} restart identity cascade`;
      for (const name of BACKUP_TABLES) {
        const rows = ready[name] ?? [];
        for (let i = 0; i < rows.length; i += 500) {
          await tx`
            insert into ${tx(name)}
            select * from jsonb_populate_recordset(null::${tx(name)}, ${tx.json(rows.slice(i, i + 500) as never)})`;
        }
      }
      for (const [table, column] of COUNTERS) {
        await tx`select setval(pg_get_serial_sequence(${table}, ${column}),
                               greatest((select max(${tx(column)}) from ${tx(table)}), 1))`;
      }
      // Whether this server holds each router's account is unknown until it is synced here.
      await tx`update servers set synced_at = null, sync_error = ''`;
    });
    committed = true;
    await fillLicenses();
    await audit(user.username, "backup_restored", "platform_db");
    let written = true;
    // Retire all previous tunnel credentials before registering the restored ones.
    for (const router of oldRouters) {
      const removed = await syncRouter(router.ip, "remove");
      if (!removed.ok) written = false;
    }
    if (!written)
      return {
        ok: false,
        error: "استُعيدت السجلات، لكن تعذّر حذف بعض حسابات النفق القديمة. أوقف التشغيل وراجع الخادم قبل المزامنة.",
      };
    const restoredRouters = await sql<
      { id: number; ip: string; state: string }[]
    >`select id::int as id, host(tunnel_ip) as ip, state from servers`;
    for (const router of restoredRouters) {
      if (router.state === "stopped") {
        await sql`update servers set state = 'pending' where id = ${router.id}`;
        const problem = await registerRouter(router.id);
        if (problem) {
          written = false;
          await sql`update servers set state = 'stopped' where id = ${router.id}`;
          continue;
        }
        await controlTunnel(router.ip, false);
        await sql`update servers set state = 'stopped' where id = ${router.id}`;
      } else if (await registerRouter(router.id)) written = false;
    }
    if (hasRadius()) {
      const names = before.map((b) => b.username);
      const radius = radiusDb();
      for (let i = 0; i < names.length; i += 5000) {
        const part = names.slice(i, i + 5000);
        await radius`delete from radcheck where username = any(${part})`;
        await radius`delete from radreply where username = any(${part})`;
        await radius`delete from radusergroup where username = any(${part})`;

      }
      // JSON does not restore the ledger: keep existing first-use clocks and usage.
      const managers = await sql<{ id: number }[]>`select id::int as id from managers`;
      for (const manager of managers) written = (await syncRadius(manager.id)) && written;
    }
    return written
      ? { ok: true }
      : { ok: false, error: "استُعيدت السجلات، لكن تعذّرت كتابة المشتركين في قاعدة RADIUS." };
  } catch (error) {
    console.error("restore failed", error);
    return {
      ok: false,
      error: committed
        ? "استُعيدت سجلات المنصة، لكن تعذّرت مزامنة RADIUS. راجع الخادم قبل التشغيل."
        : "تعذّرت الاستعادة: الملف لا يطابق جداول هذه النسخة من المنصة. لم يتغير شيء.",
    };
  }
}
