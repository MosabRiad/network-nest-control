import { demoSettings, type PlatformSettings } from "@/components/dashboard/data";
import {
  generateCredentials,
  isoToday,
  loginMinutes,
  serverLimitError,
  subdomainError,
  type Credentials,
  type Manager,
  type Plan,
  type Server,
  type ServerState,
  type SessionUser,
} from "@/components/dashboard/rules";
import { endSession, readUser, requestLabel, startSession } from "./auth.server";
import { db } from "./db.server";
import { loadDesigns } from "./designs.server";
import { hashPassword, verifyPassword } from "./password.server";
import type {
  CredentialsResult,
  PlatformData,
  SaveResult,
  SignInResult,
} from "./platform.types";
import { controlTunnel, routerReading } from "./routers.server";
import { loadNetworkData, syncRadius } from "./subscribers.server";

type ManagerRow = {
  id: number;
  name: string;
  username: string;
  network: string;
  subdomain: string;
  plan_id: string;
  expires_at: string;
  suspended: boolean;
};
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
};
type PlanRow = {
  id: string;
  name: string;
  max_active_subscribers: number;
  max_servers: number;
  block_new_at_limit: boolean;
};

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
});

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
  subscribers: 0,
  activeSubscribers: 0,
  online: 0,
  apiConnected: false,
  ping: null,
  loss: 100,
  cpu: 0,
  ram: 0,
  disk: 0,
  rx: 0,
  tx: 0,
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
  const managers = await sql<ManagerRow[]>`
    select id::int as id, name, username, network, subdomain, plan_id,
           to_char(expires_at, 'YYYY-MM-DD') as expires_at, suspended
    from managers where ${scope}::bigint is null or id = ${scope} order by id`;
  if (scope !== null && managers.length === 0) return null;
  const servers = await sql<ServerRow[]>`
    select id::int as id, manager_id::int as manager_id, name, host(tunnel_ip) as ip, routeros,
           tunnel, model, api_port, state, created_by
    from servers where ${scope}::bigint is null or manager_id = ${scope} order by id`;
  const planId = scope === null ? null : (managers[0]?.plan_id ?? "");
  const plans = await sql<PlanRow[]>`
    select id, name, max_active_subscribers, max_servers, block_new_at_limit
    from plans where ${planId}::text is null or id = ${planId} order by max_active_subscribers, id`;
  const settings = await loadSettings();
  const readings: Server[] = [];
  // Probe no more than four routers at once, per request, with a short timeout.
  for (let offset = 0; offset < servers.length; offset += 4) {
    readings.push(
      ...(await Promise.all(
        servers.slice(offset, offset + 4).map((row) => routerReading(toServer(row))),
      )),
    );
  }
  return {
    plans: plans.map(toPlan),
    managers: managers.map(toManager),
    servers: readings,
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

export async function signIn(
  username: string,
  password: string,
  remember = false,
): Promise<SignInResult> {
  const sql = db();
  const label = requestLabel();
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
  await startSession(user, loginMinutes(settings.sessionMinutes, remember));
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
  return { ok: false, error: "حُفظ التغيير لكن تعذّر تحديث قاعدة الريديس لمشتركي الشبكة." };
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
      insert into managers (id, name, username, password_hash, network, subdomain, plan_id, expires_at)
      values (${input.id}, ${input.name}, ${input.username}, ${hash}, ${input.network},
              ${input.subdomain}, ${input.planId}, ${input.expiresAt})`;
    await sql`select setval(pg_get_serial_sequence('managers', 'id'), (select max(id) from managers))`;
    return undefined;
  });

export type ManagerPatch = {
  planId?: string;
  expiresAt?: string;
  suspended?: boolean;
  subdomain?: string;
  password?: string;
};

export const updateManager = async (id: number, patch: ManagerPatch) =>
  thenSync(await changeManager(id, patch), id);

const changeManager = (id: number, patch: ManagerPatch) =>
  asAdmin("manager_updated", String(id), async () => {
    const row: Record<string, string | boolean> = {};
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
  "id" | "managerId" | "name" | "ip" | "routeros" | "tunnel" | "model" | "apiPort"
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

export const createServer = async (input: ServerInput) =>
  thenSync(await addServer(input), input.managerId);

const addServer = (input: ServerInput) =>
  asAdmin("server_created", input.name, async () => {
    if (!validTunnelIp(input.ip)) return "عنوان النفق خارج نطاق عناوين الراوترات.";
    const sql = db();
    const managers = await sql<ManagerRow[]>`
      select id::int as id, name, username, network, subdomain, plan_id,
             to_char(expires_at, 'YYYY-MM-DD') as expires_at, suspended
      from managers where id = ${input.managerId}`;
    const manager = managers[0];
    if (!manager) return "اختر المدير الذي يتبع له السيرفر.";
    const plans = await sql<PlanRow[]>`
      select id, name, max_active_subscribers, max_servers, block_new_at_limit
      from plans where id = ${manager.plan_id}`;
    const plan = plans[0] ? toPlan(plans[0]) : undefined;
    const owned = await sql<{ n: number }[]>`
      select count(*)::int as n from servers where manager_id = ${input.managerId}`;
    const current = Array.from({ length: owned[0]?.n ?? 0 }, () => ({ managerId: manager.id }));
    const refusal = serverLimitError(toManager(manager), plan, current, input.overLimit);
    if (refusal) return refusal;
    await sql`
      insert into servers (id, manager_id, name, tunnel_ip, routeros, tunnel, model, api_port)
      values (${input.id}, ${input.managerId}, ${input.name}, ${input.ip}, ${input.routeros},
              ${input.tunnel}, ${input.model}, ${input.apiPort})`;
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

export const deleteServer = async (id: number) => {
  let managerId: number | undefined;
  const result = await asAdmin("server_deleted", String(id), async () => {
    const sql = db();
    const done = await sql<{ manager_id: number }[]>`
      delete from servers where id = ${id} returning manager_id::int as manager_id`;
    await sql`delete from server_credentials where server_id = ${id}`;
    managerId = done[0]?.manager_id;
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
    await db()`
      insert into plans (id, name, max_active_subscribers, max_servers, block_new_at_limit)
      values (${plan.id}, ${plan.name}, ${plan.maxActiveSubscribers}, ${plan.maxServers},
              ${plan.blockNewAtLimit})
      on conflict (id) do update set name = excluded.name,
        max_active_subscribers = excluded.max_active_subscribers,
        max_servers = excluded.max_servers, block_new_at_limit = excluded.block_new_at_limit`;
  });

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
