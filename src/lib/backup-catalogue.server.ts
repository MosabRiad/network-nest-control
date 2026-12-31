import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { readUser } from "./auth.server";
import type { BackupFile, BackupCatalogueResult, SavedBackup } from "@/components/dashboard/rules";

async function location() {
  const user = await readUser();
  if (!user || (user.role !== "admin" && user.role !== "manager")) throw new Error("انتهت جلسة الدخول.");
  // Private directory outside the web root; never accepts a path or manager id from a browser.
  const root = process.env["KARTY_BACKUP_DIR"] ?? "/var/lib/karty/panel-backups";
  const path = join(root, user.role === "admin" ? "admin" : `network-${user.managerId}`);
  await mkdir(path, { recursive: true, mode: 0o700 });
  return path;
}
export async function storeBackup(json: string, safety = false): Promise<SavedBackup> {
  const path = await location();
  const names = await readdir(path);
  if (names.filter((n) => n.endsWith(".meta")).length >= 100) throw new Error("وصلت قائمة النسخ إلى 100 نسخة. احذف نسخة قديمة قبل المتابعة.");
  const bytes = Buffer.byteLength(json);
  if (bytes > 50_000_000) throw new Error("النسخة أكبر من 50 MB.");
  const file = JSON.parse(json) as BackupFile;
  const item: SavedBackup = { id: randomUUID(), createdAt: new Date().toISOString(), bytes,
    records: Object.values(file.tables).reduce((n, rows) => n + rows.length, 0), safety, kind: file.kind };
  await writeFile(join(path, `${item.id}.tmp`), json, { mode: 0o600, flag: "wx" });
  await rename(join(path, `${item.id}.tmp`), join(path, `${item.id}.json`));
  await writeFile(join(path, `${item.id}.meta`), JSON.stringify(item), { mode: 0o600, flag: "wx" });
  return item;
}
export async function catalogue(action: "list" | "get" | "delete", id?: string): Promise<BackupCatalogueResult> {
  try {
    const path = await location();
    if (action !== "list") {
      if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error("رقم النسخة غير صالح.");
      if (action === "get") {
        const size = (await stat(join(path, `${id}.json`))).size;
        if (size > 50_000_000) throw new Error("النسخة أكبر من الحجم المسموح.");
        return { ok: true, items: [], json: await readFile(join(path, `${id}.json`), "utf8") };
      }
      await unlink(join(path, `${id}.meta`));
      await unlink(join(path, `${id}.json`));
    }
    const names = (await readdir(path)).filter((n) => n.endsWith(".meta")).slice(0, 100);
    const items: SavedBackup[] = [];
    for (const name of names) items.push(JSON.parse(await readFile(join(path, name), "utf8")) as SavedBackup);
    return { ok: true, items: items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
  } catch (error) {
    console.error("private backup catalogue failed", error);
    return { ok: false, error: "تعذّر الوصول إلى النسخ المحفوظة. تحقق من صلاحيات مجلد النسخ على الخادم." };
  }
}
