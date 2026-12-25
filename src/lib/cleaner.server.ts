import {
  MIN_CLEAN_DAYS,
  orphanNames,
  sessionsCleanable,
  type CleanTask,
} from "@/components/dashboard/rules";
import { readUser } from "./auth.server";
import { db, hasRadius, radiusDb } from "./db.server";
import type { CleanResult } from "./platform.types";
import { firstUseReady, namer, syncRadius } from "./subscribers.server";

const chunks = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Rows of radius_db that belong to usernames the panel no longer has. */
async function cleanLeftovers(): Promise<number> {
  const radius = radiusDb();
  const firstUse = await firstUseReady();
  const held = await radius<{ username: string }[]>`
    select username from radacct union select username from radcheck
    union select username from radreply union select username from radusergroup`;
  const waiting = firstUse
    ? await radius<{ username: string }[]>`select username from karty_first_use`
    : [];
  // The panel's accounts are read after FreeRADIUS's, so an account added meanwhile is known.
  const key = await namer();
  const name = (row: { manager_id: number; username: string }) => key(row.manager_id, row.username);
  const known = await db()<{ manager_id: number; username: string }[]>`
    select manager_id::int as manager_id, username from subscribers`;
  const gone = orphanNames(
    [...held, ...waiting].map((r) => r.username),
    known.map(name),
  );
  let deleted = 0;
  for (const part of chunks(gone, 2000)) {
    for (const table of ["radacct", "radcheck", "radreply", "radusergroup"] as const) {
      const done = await radius`delete from ${radius(table)} where username = any(${part})`;
      deleted += done.count;
    }
    if (firstUse) {
      const done = await radius`delete from karty_first_use where username = any(${part})`;
      deleted += done.count;
    }
  }
  // A name taken by a new account during the cleaning gets its RADIUS rows written again.
  const removed = new Set(gone);
  const now = await db()<{ manager_id: number; username: string }[]>`
    select manager_id::int as manager_id, username from subscribers`;
  const reused = new Set(now.filter((row) => removed.has(name(row))).map((row) => row.manager_id));
  for (const managerId of reused) await syncRadius(managerId);
  return deleted;
}

/** Closed sessions older than `days`, only of accounts nothing is counted from any more. */
async function cleanSessions(days: number): Promise<number> {
  const key = await namer();
  const accounts = await db()<
    { manager_id: number; username: string; time_minutes: number; started_at: string | null }[]
  >`
    select s.manager_id::int as manager_id, s.username, p.time_minutes, s.started_at
    from subscribers s join packages p on p.id = s.package_id`;
  const names = accounts
    .filter((a) => sessionsCleanable({ timeMinutes: a.time_minutes, startedAt: a.started_at }))
    .map((a) => key(a.manager_id, a.username));
  const radius = radiusDb();
  let deleted = 0;
  for (const part of chunks(names, 2000)) {
    const done = await radius`
      delete from radacct
      where acctstoptime is not null and acctstoptime < now() - make_interval(days => ${days})
        and username = any(${part})`;
    deleted += done.count;
  }
  return deleted;
}

/** One cleaning task of the administration's table cleaner; returns how many rows left. */
export async function cleanTables(task: CleanTask, days: number): Promise<CleanResult> {
  const user = await readUser();
  if (user?.role !== "admin") {
    return { ok: false, error: "منظف الجداول لإدارة المنصة فقط. سجّل الدخول من جديد." };
  }
  if (!Number.isInteger(days) || days < MIN_CLEAN_DAYS) {
    return { ok: false, error: `أقل مدة للاحتفاظ ${MIN_CLEAN_DAYS} أيام.` };
  }
  try {
    let deleted = 0;
    if (task === "log") {
      const done = await db()`
        delete from audit_log where at < now() - make_interval(days => ${days})`;
      deleted = done.count;
    } else if (!hasRadius()) {
      return { ok: false, error: "قاعدة الريديس غير متصلة على هذا الخادم." };
    } else {
      deleted = task === "sessions" ? await cleanSessions(days) : await cleanLeftovers();
    }
    await db()`insert into audit_log (actor, action, target, details)
               values (${user.username}, 'tables_cleaned', ${task},
                       ${db().json({ note: `${task}: ${deleted}` })})`;
    return { ok: true, deleted };
  } catch (error) {
    console.error("table cleaning failed", error);
    return { ok: false, error: "تعذّر تنظيف الجدول. لم يُحذف شيء من هذه المهمة أو حُذف جزء منها فقط." };
  }
}
