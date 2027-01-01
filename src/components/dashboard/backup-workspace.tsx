import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import { DatabaseBackup, Download, Upload, Trash2, RefreshCw, ShieldCheck, HardDrive, Archive } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useDemo } from "./store";
import { saveFile } from "./ui";
import { BrandSpinner } from "./brand";
import { confirmAction } from "./confirm-action";
import {
  backupError,
  combineBackupTables,
  DEFAULT_RESTORE,
  RESTORE_WORD,
  type BackupFile,
  type RestoreGroup,
  type SavedBackup,
} from "./rules";

const labels: Record<RestoreGroup, string> = {
  subscribers: "المشتركون",
  cards: "الكروت والدفعات",
  packages: "الباقات",
  servers: "السيرفرات (NAS)",
  managers: "المدراء والخطط",
  designs: "التصميمات",
};
export function BackupWorkspace({ network = false }: { network?: boolean }) {
  const store = useDemo();
  const { session, managers, backupCatalogue } = store;
  const { backupView: view } = useSearch({ strict: false });
  const tab = view === "restore" || view === "daily" ? view : "copies";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [file, setFile] = useState<BackupFile | null>(null);
  const [current, setCurrent] = useState<BackupFile | null>(null);
  const [filename, setFilename] = useState("");
  const [word, setWord] = useState("");
  const [options, setOptions] = useState(DEFAULT_RESTORE);
  const catalogue = useQuery({
    queryKey: ["private-backups", session.user?.role, session.user?.role === "manager" ? session.user.managerId : null],
    queryFn: () => backupCatalogue("list"),
  });
  const items = catalogue.data?.ok ? catalogue.data.items : [];
  const exportFile = network ? store.exportNetworkBackup : store.exportBackup;
  const restoreFile = network ? store.restoreNetworkBackup : store.restoreBackup;
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch {
      setError("تعذّر تنفيذ العملية. لم يتم تأكيد نجاحها؛ راجع سجل النشاط.");
    } finally {
      setBusy(false);
    }
  }
  async function select(json: string, name: string) {
    setFile(null);
    setWord("");
    const parsed: unknown = JSON.parse(json);
    const problem = backupError(
      parsed,
      network ? (session.live ? "network" : "network-panel") : session.live ? "database" : "panel",
    );
    if (problem) {
      setError(problem);
      return;
    }
    const before = await exportFile();
    if (!before.ok) {
      setError(before.error);
      return;
    }
    setCurrent(JSON.parse(before.json) as BackupFile);
    setFile(parsed as BackupFile);
    setFilename(name);
  }
  async function read(item: SavedBackup, download: boolean) {
    const result = await backupCatalogue("get", item.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (!result.json) return;
    if (download) {
      saveFile(`karty-${item.id}.json`, new Blob([result.json], { type: "application/json" }));
      setMessage("تم تنزيل النسخة بنجاح. احتفظ بها في مكان آمن.");
    } else await select(result.json, item.safety ? "نسخة الأمان" : `نسخة ${item.createdAt.slice(0, 10)}`);
  }
  const ready = current && file ? combineBackupTables(current.tables, file.tables, options) : null;
  const groups: RestoreGroup[] = network
    ? ["subscribers", "cards", "packages", "designs"]
    : ["subscribers", "cards", "packages", "servers", "managers", "designs"];
  const summarize = (name: string) => {
    const old = (current?.tables[name] ?? []) as Record<string, unknown>[];
    const next = (ready?.[name] ?? []) as Record<string, unknown>[];
    const key = (r: Record<string, unknown>) => String(r["id"] ?? r["server_id"] ?? r["record_id"] ?? "settings");
    const oldKeys = new Map(old.map((r) => [key(r), r]));
    const nextKeys = new Set(next.map(key));
    return {
      added: next.filter((r) => !oldKeys.has(key(r))).length,
      updated: next.filter((r) => oldKeys.has(key(r)) && JSON.stringify(oldKeys.get(key(r))) !== JSON.stringify(r))
        .length,
      deleted: old.filter((r) => !nextKeys.has(key(r))).length,
    };
  };
  return (
    <div className="backup-workspace">
      <header className="backup-banner">
        <span className="backup-banner-icon">
          <DatabaseBackup size={34} />
        </span>
        <div>
          <small>كرتي اونلاين · {network ? managers[0]?.network : "إدارة المنصة"}</small>
          <h2>النسخ الاحتياطي والاستعادة</h2>
        </div>
        <div className="backup-banner-meta">
          <strong>{items.length.toLocaleString("en-US")}</strong>
          <span>نسخة محفوظة</span>
          <small>{items[0] ? `آخر نسخة ${items[0].createdAt.slice(0, 10)}` : "لم تُنشأ نسخة بعد"}</small>
        </div>
      </header>
      <nav className="backup-nav" aria-label="أقسام النسخ الاحتياطي">
        {(
          [
            { id: "copies", label: "النسخ الاحتياطي", Icon: Archive },
            { id: "restore", label: "استعادة قاعدة البيانات", Icon: Upload },
            { id: "daily", label: "النسخة اليومية الكاملة", Icon: HardDrive },
          ] as const
        ).map(({ id, label, Icon }) =>
          network ? (
            <Link
              key={id}
              to="/settings"
              search={{ tab: "backup", backupView: id }}
              className={tab === id ? "active" : ""}
            >
              <Icon size={17} />
              {label}
            </Link>
          ) : (
            <Link key={id} to="/backup" search={{ backupView: id }} className={tab === id ? "active" : ""}>
              <Icon size={17} />
              {label}
            </Link>
          ),
        )}
      </nav>
      {error && (
        <p className="save-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="info-box" role="status">
          {message}
        </p>
      )}
      {busy && (
        <div className="backup-progress" role="status">
          <BrandSpinner size={28} /> جارٍ تنفيذ العملية…
        </div>
      )}
      {tab === "copies" && (
        <section className="panel backup-panel">
          <div className="panel-header">
            <h2>
              <Archive size={20} /> النسخ المحفوظة
            </h2>
            <div className="button-row">
              <button
                className="secondary-button"
                aria-label="تحديث قائمة النسخ"
                disabled={busy}
                onClick={() => void catalogue.refetch()}
              >
                <RefreshCw size={17} />
              </button>
              <button
                className="primary-button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const result = await backupCatalogue("create");
                    if (!result.ok) {
                      setError(result.error);
                      return;
                    }
                    await catalogue.refetch();
                    setMessage("تم إنشاء النسخة وحفظها في القائمة.");
                  })
                }
              >
                <DatabaseBackup size={17} /> إنشاء نسخة
              </button>
            </div>
          </div>
          <div className="backup-body">
            <p>نسخ {network ? "شبكتك" : "بيانات اللوحة"} فقط، دون سجل الجلسات. تحتوي على كلمات مرور؛ لا تشاركها.</p>
            {catalogue.isPending ? (
              <BrandSpinner size={28} />
            ) : catalogue.data && !catalogue.data.ok ? (
              <p role="alert" className="save-error">
                {catalogue.data.error}
              </p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>الخيارات</th>
                      <th>تاريخ الإنشاء</th>
                      <th>النوع</th>
                      <th>الحجم</th>
                      <th>السجلات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <div className="button-row">
                            <button
                              className="secondary-button"
                              disabled={busy}
                              onClick={() => void run(() => read(item, true))}
                              aria-label={`تنزيل نسخة ${item.id}`}
                            >
                              <Download size={16} />
                              تنزيل
                            </button>
                            <button
                              className="secondary-button"
                              disabled={busy}
                              onClick={() => void run(() => read(item, false))}
                            >
                              اختيار للاستعادة
                            </button>
                            <button
                              className="danger-button"
                              disabled={busy}
                              aria-label={`حذف نسخة ${item.id}`}
                              onClick={() =>
                                confirmAction(
                                  "حذف النسخة الاحتياطية",
                                  "سيُحذف هذا الملف من الخادم فقط، ولن تتغير بيانات الشبكة.",
                                  () =>
                                    run(async () => {
                                      const result = await backupCatalogue("delete", item.id);
                                      if (!result.ok) return setError(result.error);
                                      await catalogue.refetch();
                                      setMessage("تم حذف النسخة.");
                                    }),
                                )
                              }
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                        <td dir="ltr">{item.createdAt.slice(0, 19).replace("T", " ")} UTC</td>
                        <td>{item.safety ? "نسخة أمان" : network ? "شبكة JSON" : "لوحة JSON"}</td>
                        <td dir="ltr">{(item.bytes / 1024).toFixed(1)} KB</td>
                        <td>{item.records.toLocaleString("en-US")}</td>
                      </tr>
                    ))}
                    {!items.length && (
                      <tr>
                        <td colSpan={5}>
                          <div className="backup-empty">
                            <DatabaseBackup size={34} />
                            <strong>لا توجد نسخ محفوظة</strong>
                            <span>أنشئ أول نسخة لحماية بياناتك.</span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            {file && (
              <p className="info-box">تم اختيار {filename}. افتح «استعادة قاعدة البيانات» لمراجعتها قبل التنفيذ.</p>
            )}
          </div>
        </section>
      )}
      {tab === "restore" && (
        <section className="panel backup-panel">
          <div className="panel-header">
            <h2>
              <Upload size={20} /> استعادة قاعدة البيانات
            </h2>
            <span className="backup-format">كرتي اونلاين · JSON</span>
          </div>
          <div className="backup-body edit-form">
            <p>اختر النسخة وراجع المعاينة قبل الاستعادة.</p>
            <label className="file-field backup-upload">
              ملف النسخة JSON
              <span>
                <Upload size={20} />
                {filename || "اختيار ملف النسخة"}
              </span>
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  setFile(null);
                  setWord("");
                  if (!picked) return;
                  setFilename(picked.name);
                  if (picked.size > 50_000_000) return setError("الملف أكبر من 50 MB.");
                  void run(async () => select(await picked.text(), picked.name));
                }}
              />
            </label>
            <div className="switch-row">
              <span id="backup-clear-label">
                تفريغ البيانات الحالية قبل الاستيراد<small>عند الإلغاء: دمج النسخة مع البيانات الحالية.</small>
              </span>
              <Switch
                disabled={busy}
                aria-labelledby="backup-clear-label"
                checked={options.clear}
                onCheckedChange={(clear) => {
                  setOptions({ ...options, clear });
                  setWord("");
                }}
              />
            </div>
            <fieldset className="backup-keep">
              <legend>الجداول التي لا يُراد تغييرها</legend>
              {groups.map((group) => (
                <label key={group}>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={options.keep.includes(group)}
                    onChange={(e) => {
                      setOptions({
                        ...options,
                        keep: e.target.checked ? [...options.keep, group] : options.keep.filter((g) => g !== group),
                      });
                      setWord("");
                    }}
                  />
                  {labels[group]}
                </label>
              ))}
            </fieldset>
            <div className="info-box">
              <ShieldCheck size={18} /> تُحفظ نسخة أمان قبل الاستعادة على الخادم. سجل الجلسات وأول دخول لا يتغيران.
            </div>
            {file && ready && (
              <>
                <h3>معاينة {filename}</h3>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>الجدول</th>
                        <th>إضافة</th>
                        <th>تغيير</th>
                        <th>حذف</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.keys(ready).map((name) => {
                        const n = summarize(name);
                        const title: Record<string, string> = {
                          plans: "الخطط",
                          managers: "المدراء",
                          servers: "السيرفرات",
                          subscribers: "المشتركون والكروت",
                          card_batches: "دفعات الكروت",
                          packages: "الباقات",
                          card_designs: "التصميمات",
                          settings: "الإعدادات",
                          deleted_servers: "سجل السيرفرات",
                          server_credentials: "مفاتيح السيرفرات",
                        };
                        return (
                          <tr key={name}>
                            <td>{title[name] ?? name}</td>
                            <td>{n.added}</td>
                            <td>{n.updated}</td>
                            <td>{n.deleted}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <small>
                  معاينة مقارنة بوقت اختيار الملف؛ يتحقق الخادم مجدداً عند التنفيذ. السجلات غير المتغيرة تُحفظ دون
                  استبدال في وضع الدمج.
                </small>
                <label>
                  اكتب RESTORE لتأكيد الاستعادة
                  <input
                    dir="ltr"
                    value={word}
                    autoComplete="off"
                    disabled={busy}
                    onChange={(e) => setWord(e.target.value)}
                  />
                </label>
                <button
                  className="danger-button"
                  disabled={busy || word !== RESTORE_WORD}
                  onClick={() =>
                    confirmAction(
                      "تأكيد استعادة البيانات",
                      "ستُطبّق الخيارات الموضحة في المعاينة. لا تغلق الصفحة أثناء التنفيذ.",
                      () =>
                        run(async () => {
                          const result = await restoreFile(file, word, options);
                          await catalogue.refetch();
                          if (!result.ok) {
                            setError(result.error);
                            return;
                          }
                          setFile(null);
                          setWord("");
                          setMessage("تمت استعادة البيانات. راجع السيرفرات وسجل النشاط قبل التشغيل.");
                        }),
                    )
                  }
                >
                  <Upload size={17} /> تأكيد الاستعادة
                </button>
              </>
            )}
          </div>
        </section>
      )}
      {tab === "daily" && (
        <section className="panel backup-panel">
          <div className="panel-header">
            <h2>
              <HardDrive size={20} /> النسخة اليومية الكاملة
            </h2>
          </div>
          <div className="backup-body">
            <div className="info-box">
              <ShieldCheck size={22} /> تشمل البيانات وسجل الجلسات وإعدادات الخادم.
            </div>
            <p>إدارتها واستعادتها من الخادم فقط؛ حالتها غير متاحة حاليا.</p>
            <p> </p>
          </div>
        </section>
      )}
    </div>
  );
}
