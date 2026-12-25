import {
  forwardExpiry,
  forwardProblem,
  pickForwardPort,
  type ForwardDraft,
  type PortForward,
  type RestartUnit,
} from "@/components/dashboard/rules";
import { readUser } from "./auth.server";
import { db } from "./db.server";
import type { ForwardsResult, SaveResult } from "./platform.types";
import { applyForwards, restartUnit } from "./routers.server";

const SIGNED_OUT = "هذه الصفحة لإدارة المنصة فقط. سجّل الدخول من جديد.";
const NOT_APPLIED =
  "حُفظ التغيير، لكن تعذّر تطبيقه على الخادم الآن. يُعاد تطبيقه تلقائياً خلال دقيقة؛ إن لم يحدث فشغّل install.sh على الخادم.";

const admin = async () => {
  const user = await readUser();
  return user?.role === "admin" ? user : null;
};

async function readForwards(): Promise<PortForward[]> {
  return db()<PortForward[]>`
    select id::int as id, server_id::int as "serverId", protocol, external_port as "externalPort",
           internal_port as "internalPort", enabled, auto_minutes as "autoMinutes",
           to_char(expires_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as "expiresAt"
    from port_forwards order by id`;
}

const audit = (actor: string, action: string, target: string) =>
  db()`insert into audit_log (actor, action, target) values (${actor}, ${action}, ${target})`;

/** Saved, then applied: a failed apply is reported, the minute job applies it again. */
async function applied(): Promise<SaveResult> {
  const refused = await applyForwards();
  if (refused === null) return { ok: true };
  console.error("port forwards were not applied", refused);
  return { ok: false, error: NOT_APPLIED };
}

export async function listForwards(): Promise<ForwardsResult> {
  if (!(await admin())) return { ok: false, error: SIGNED_OUT };
  return { ok: true, forwards: await readForwards() };
}

export async function createForward(draft: ForwardDraft): Promise<SaveResult> {
  const user = await admin();
  if (!user) return { ok: false, error: SIGNED_OUT };
  const taken = await readForwards();
  const problem = forwardProblem(draft, taken);
  if (problem) return { ok: false, error: problem };
  const port = draft.externalPort || pickForwardPort(draft.protocol, taken);
  if (!port) return { ok: false, error: "كل بورتات النطاق مستخدمة. احذف توجيهاً قديماً." };
  const servers = await db()<{ name: string }[]>`select name from servers where id = ${draft.serverId}`;
  const server = servers[0];
  if (!server) return { ok: false, error: "السيرفر غير موجود. حدّث الصفحة." };
  const expiry = forwardExpiry(draft.autoMinutes, Date.now());
  try {
    await db()`
      insert into port_forwards
        (server_id, protocol, external_port, internal_port, auto_minutes, expires_at, created_by)
      values (${draft.serverId}, ${draft.protocol}, ${port}, ${draft.internalPort}, ${draft.autoMinutes},
              ${expiry === null ? null : `${expiry}Z`}::timestamptz, ${user.username})`;
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      return { ok: false, error: "هذا البورت الخارجي حُجز للتو. أعد المحاولة." };
    }
    throw error;
  }
  await audit(user.username, "forward_saved", `${server.name} ${draft.protocol}/${port} → ${draft.internalPort}`);
  return applied();
}

export async function switchForward(id: number, enabled: boolean): Promise<SaveResult> {
  const user = await admin();
  if (!user) return { ok: false, error: SIGNED_OUT };
  // Switching on starts the forward's own closing period again.
  const rows = await db()<{ protocol: string; port: number }[]>`
    update port_forwards
    set enabled = ${enabled},
        expires_at = case when ${enabled} and auto_minutes > 0
                          then now() + make_interval(mins => auto_minutes) end
    where id = ${id}
    returning protocol, external_port as port`;
  const row = rows[0];
  if (!row) return { ok: false, error: "التوجيه غير موجود. حدّث الصفحة." };
  await audit(user.username, enabled ? "forward_on" : "forward_off", `${row.protocol}/${row.port}`);
  return applied();
}

export async function deleteForward(id: number): Promise<SaveResult> {
  const user = await admin();
  if (!user) return { ok: false, error: SIGNED_OUT };
  const rows = await db()<{ protocol: string; port: number }[]>`
    delete from port_forwards where id = ${id} returning protocol, external_port as port`;
  const row = rows[0];
  if (!row) return { ok: true };
  await audit(user.username, "forward_deleted", `${row.protocol}/${row.port}`);
  return applied();
}

/** Restart only, of one of the four services; recorded whether it worked or not. */
export async function restartService(unit: RestartUnit): Promise<SaveResult> {
  const user = await admin();
  if (!user) return { ok: false, error: SIGNED_OUT };
  const refused = await restartUnit(unit);
  await audit(user.username, "service_restarted", refused === null ? unit : `${unit} (فشل)`);
  if (refused === null) return { ok: true };
  console.error("service restart refused", unit, refused);
  return {
    ok: false,
    error: "لم تُنفَّذ إعادة التشغيل: رفضها الخادم أو لم تعد الخدمة للعمل. راجع حالة الخدمة في الأعلى.",
  };
}
