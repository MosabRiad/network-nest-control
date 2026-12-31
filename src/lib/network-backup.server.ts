import {
  combineBackupTables,
  DEFAULT_RESTORE,
  type RestoreOptions,
  BACKUP_APP,
  BACKUP_VERSION,
  NETWORK_BACKUP_TABLES,
  RESTORE_WORD,
  backupError,
  remapNetworkBackup,
  restoreConflicts,
  type BackupFile,
  type NetworkTables,
} from "@/components/dashboard/rules";
import { readUser } from "./auth.server";
import { db } from "./db.server";
import type { BackupResult, SaveResult } from "./platform.types";
import { namesScoped, syncRadius } from "./subscribers.server";

const OWNER_ONLY = "انتهت جلسة الدخول. سجّل الدخول إلى لوحة شبكتك من جديد.";

/** One network's packages, batches, accounts and card designs as a file, for its own manager. */
export async function exportNetworkBackup(): Promise<BackupResult> {
  const user = await readUser();
  if (user?.role !== "manager") return { ok: false, error: OWNER_ONLY };
  try {
    const sql = db();
    const tables: BackupFile["tables"] = {};
    await sql.begin("isolation level repeatable read read only", async (tx) => {
      for (const name of NETWORK_BACKUP_TABLES) {
        const rows = await tx<{ row: unknown }[]>`
          select to_jsonb(t) as row from ${tx(name)} t where t.manager_id = ${user.managerId} order by t.id`;
        tables[name] = rows.map((r) => r.row);
      }
    });
    await sql`insert into audit_log (actor, action, target)
              values (${user.username}, 'network_backup_exported', ${String(user.managerId)})`;
    return {
      ok: true,
      json: JSON.stringify({
        app: BACKUP_APP,
        version: BACKUP_VERSION,
        kind: "network",
        exportedAt: new Date().toISOString(),
        tables,
      }),
    };
  } catch (error) {
    console.error("network backup failed", error);
    return { ok: false, error: "تعذّر تجهيز النسخة الاحتياطية للشبكة." };
  }
}

/**
 * Replaces the signed-in network's packages, batches, accounts and designs with the file's, in
 * one transaction. Rows never keep another network's number or router, so no other network is
 * touched; until usernames are told apart per network, a name another network holds refuses it.
 */
export async function restoreNetworkBackup(file: unknown, word: string, options: RestoreOptions = DEFAULT_RESTORE): Promise<SaveResult> {
  const user = await readUser();
  if (user?.role !== "manager") return { ok: false, error: OWNER_ONLY };
  if (word !== RESTORE_WORD) return { ok: false, error: `اكتب ${RESTORE_WORD} لتأكيد الاستعادة.` };
  const problem = backupError(file, "network");
  if (problem) return { ok: false, error: problem };
  let tables = (file as BackupFile).tables as NetworkTables;
  const own = user.managerId;
  let names = tables.subscribers.map((row) => String(row["username"] ?? ""));
  const sql = db();
  const scoped = await namesScoped();
  let removed: string[] = [];
  try {
    const refused = await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${own}::bigint)`;
      const current: BackupFile["tables"] = {};
      for (const name of NETWORK_BACKUP_TABLES) {
        current[name] = (await tx<{ row: unknown }[]>`select to_jsonb(t) as row from ${tx(name)} t where manager_id = ${own}`).map((r) => r.row);
      }
      const { storeBackup } = await import("./backup-catalogue.server");
      await storeBackup(JSON.stringify({ app: BACKUP_APP, version: BACKUP_VERSION, kind: "network", exportedAt: new Date().toISOString(), tables: current }), true);
      tables = combineBackupTables(current, tables, options) as NetworkTables;
      names = tables.subscribers.map((row) => String(row["username"] ?? ""));
      // Another network's names matter only while FreeRADIUS cannot tell networks apart.
      const taken = scoped
        ? []
        : await tx<{ username: string }[]>`
        select username from subscribers where manager_id <> ${own} and username = any(${names})`;
      const clash = restoreConflicts(names, taken.map((t) => t.username));
      if (clash.length > 0) {
        return `لم تُنفّذ الاستعادة: ${clash.length} اسم مستخدم في النسخة مستخدم الآن في شبكة أخرى (مثل ${clash[0] ?? ""}).`;
      }
      const before = await tx<{ username: string }[]>`
        select username from subscribers where manager_id = ${own}`;
      const routers = await tx<{ id: number }[]>`
        select id::int as id from servers where manager_id = ${own}`;
      const take = async (table: string, count: number) =>
        count === 0
          ? []
          : (
              await tx<{ id: number }[]>`
                select nextval(pg_get_serial_sequence(${table}, 'id'))::int as id
                from generate_series(1, ${count})`
            ).map((r) => r.id);
      const ready = remapNetworkBackup(
        tables,
        own,
        {
          packages: await take("packages", tables.packages.length),
          card_batches: await take("card_batches", tables.card_batches.length),
          subscribers: await take("subscribers", tables.subscribers.length),
          card_designs: await take("card_designs", tables.card_designs.length),
        },
        routers.map((r) => r.id),
      );
      if (typeof ready === "string") return ready;
      await tx`delete from subscribers where manager_id = ${own}`;
      await tx`delete from card_batches where manager_id = ${own}`;
      await tx`delete from packages where manager_id = ${own}`;
      await tx`delete from card_designs where manager_id = ${own}`;
      for (const name of NETWORK_BACKUP_TABLES) {
        const rows = ready[name];
        for (let i = 0; i < rows.length; i += 500) {
          await tx`
            insert into ${tx(name)}
            select * from jsonb_populate_recordset(null::${tx(name)}, ${tx.json(rows.slice(i, i + 500) as never)})`;
        }
      }
      const kept = new Set(names);
      removed = before.map((b) => b.username).filter((name) => !kept.has(name));
      return null;
    });
    if (refused) return { ok: false, error: refused };
  } catch (error) {
    console.error("network restore failed", error);
    return {
      ok: false,
      error: "تعذّرت الاستعادة: الملف لا يطابق جداول هذه النسخة من المنصة. لم يتغير شيء.",
    };
  }
  await sql`insert into audit_log (actor, action, target, details)
            values (${user.username}, 'network_backup_restored', ${String(own)},
                    ${sql.json({ note: `${names.length} حساب` })})`;
  return (await syncRadius(own, undefined, removed))
    ? { ok: true }
    : { ok: false, error: "استُعيدت سجلات الشبكة، لكن تعذّرت كتابة المشتركين في قاعدة RADIUS." };
}
