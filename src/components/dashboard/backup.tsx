import { useState } from "react";
import { DatabaseBackup, Download, FileUp, ShieldAlert, Upload } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { DashboardShell, PageHeading } from "./shell";
import { ExpiryInput, FormSelect } from "./ui";
import { useDemo } from "./store";
import {
  addMinutes,
  backupError,
  csvAccounts,
  importPlan,
  isoNow,
  MAX_IMPORT,
  parseCsv,
  radiusSqlAccounts,
  RESTORE_WORD,
  type BackupFile,
  type ImportedAccount,
  type ServiceType,
} from "./rules";

export function BackupPage() {
  const {
    session,
    settings,
    managers,
    packages,
    subscribers,
    cards,
    exportBackup,
    restoreBackup,
    importAccounts,
  } = useDemo();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [backup, setBackup] = useState<BackupFile | null>(null);
  const [word, setWord] = useState("");
  const [accounts, setAccounts] = useState<ImportedAccount[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [managerId, setManagerId] = useState(managers[0]?.id ?? 0);
  const [packageId, setPackageId] = useState(0);
  const [service, setService] = useState<ServiceType>("hotspot");
  const [update, setUpdate] = useState(false);
  const [expiresAt, setExpiry] = useState(addMinutes(isoNow(), 43_200));
  const all = [...subscribers, ...cards];
  const plan = importPlan(
    accounts,
    new Set(all.filter((s) => s.managerId === managerId).map((s) => s.username)),
    new Set(all.filter((s) => s.managerId !== managerId).map((s) => s.username)),
    update,
  );
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await action();
    } catch {
      setError("تعذّر تنفيذ العملية. تحقق من الملف وحاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }
  async function readFile(file: File | undefined, kind: "backup" | "import") {
    if (!file) return;
    setError("");
    setMessage("");
    if (kind === "backup") {
      setBackup(null);
      setWord("");
    } else {
      setAccounts([]);
    }
    if (file.size > (kind === "backup" ? 50_000_000 : 10_000_000)) {
      setError("الملف أكبر من الحجم المسموح.");
      return;
    }
    try {
      const text = await file.text();
      if (kind === "backup") {
        const value: unknown = JSON.parse(text);
        const problem = backupError(value, session.live ? "database" : "panel");
        if (problem) {
          setError(problem);
          return;
        }
        setBackup(value as BackupFile);
      } else {
        const result = file.name.toLowerCase().endsWith(".sql")
          ? radiusSqlAccounts(text, settings.timezone)
          : csvAccounts(parseCsv(text), settings.timezone);
        if (!result.accounts.length) {
          setError(
            "لم نجد حسابات صالحة. استخدم أعمدة username و password، أو ملف SQL لجداول radcheck و radreply.",
          );
          return;
        }
        if (result.accounts.length > MAX_IMPORT) {
          setError(`الحد الأقصى ${MAX_IMPORT} حساب في العملية الواحدة.`);
          return;
        }
        setAccounts(result.accounts);
        setSkipped(result.skipped);
      }
    } catch {
      setError("تعذّرت قراءة الملف. اختر JSON للنسخة أو CSV / SQL للاستيراد.");
    }
  }
  return (
    <DashboardShell title="النسخ الاحتياطي والاستيراد">
      <PageHeading
        title="النسخ الاحتياطي والاستيراد"
        description="احتفظ بنسخة من بياناتك، أو انقل حسابات المشتركين من نظام ريديس آخر."
      />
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
      <div className="backup-grid">
        <section className="panel backup-panel">
          <div className="panel-header">
            <h2>
              <DatabaseBackup size={20} /> تنزيل نسخة احتياطية
            </h2>
          </div>
          <div className="backup-body">
            <p>
              نسخة JSON تشمل المدراء والخطط والسيرفرات والباقات والمشتركين والكروت والتصميمات
              والإعدادات.
            </p>
            <div className="info-box">
              <ShieldAlert size={18} /> يحتوي الملف على كلمات مرور ومفاتيح خاصة. احتفظ به في مكان
              آمن ولا تشاركه. لا يشمل حسابات الإدارة أو سجل جلسات RADIUS أو ملفات تشغيل الخادم.
            </div>
            <button
              className="primary-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const result = await exportBackup();
                  if (!result.ok) {
                    setError(result.error);
                    return;
                  }
                  const url = URL.createObjectURL(
                    new Blob([result.json], { type: "application/json" }),
                  );
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = `karty-backup-${new Date().toISOString().slice(0, 10)}.json`;
                  link.click();
                  URL.revokeObjectURL(url);
                  setMessage("تم تجهيز النسخة وتنزيلها.");
                })
              }
            >
              <Download size={17} /> تنزيل النسخة JSON
            </button>
          </div>
        </section>
        <section className="panel backup-panel">
          <div className="panel-header">
            <h2>
              <Upload size={20} /> استعادة نسخة
            </h2>
          </div>
          <div className="backup-body edit-form">
            <p>
              الاستعادة تستبدل جميع سجلات المنصة الحالية. خذ نسخة أولاً. بعد الاستعادة أعد مزامنة
              السيرفرات وروابط الشبكات على الخادم.
            </p>
            <label className="file-field">
              ملف النسخة JSON
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={(e) => void readFile(e.target.files?.[0], "backup")}
              />
            </label>
            {backup && (
              <div className="info-box">
                نسخة بتاريخ <span dir="ltr">{backup.exportedAt}</span> ·{" "}
                {Object.values(backup.tables).reduce((n, rows) => n + rows.length, 0)} سجل.
              </div>
            )}
            <label>
              اكتب RESTORE لتأكيد الاستبدال
              <input
                dir="ltr"
                value={word}
                onChange={(e) => setWord(e.target.value)}
                autoComplete="off"
              />
            </label>
            <button
              className="danger-button"
              disabled={busy || !backup || word !== RESTORE_WORD}
              onClick={() =>
                void run(async () => {
                  const result = await restoreBackup(backup, word);
                  if (!result.ok) {
                    setError(result.error);
                    return;
                  }
                  setMessage("استُعيدت سجلات المنصة. راجع السيرفرات وأعد مزامنتها قبل التشغيل.");
                  setBackup(null);
                  setWord("");
                })
              }
            >
              <Upload size={17} /> استعادة واستبدال السجلات
            </button>
          </div>
        </section>
      </div>
      <section className="panel backup-panel">
        <div className="panel-header">
          <h2>
            <FileUp size={20} /> استيراد من ريديس آخر
          </h2>
        </div>
        <div className="backup-body edit-form">
          <p>
            ارفع CSV محفوظاً من Excel (username، password، name، mobile، expiresAt)، أو SQL لجداول
            FreeRADIUS. تُقرأ الحسابات فقط ولا تُنفّذ أوامر SQL من الملف.
          </p>
          <div className="form-grid">
            <FormSelect
              label="الشبكة المستهدفة"
              value={String(managerId)}
              onChange={(v) => {
                setManagerId(Number(v));
                setPackageId(0);
              }}
              options={managers.map((m) => ({ value: String(m.id), label: m.network }))}
            />
            <FormSelect
              label="باقة الحسابات"
              value={packageId ? String(packageId) : "none"}
              onChange={(v) => setPackageId(Number(v))}
              options={[
                { value: "none", label: "اختر الباقة" },
                ...packages
                  .filter((p) => p.managerId === managerId)
                  .map((p) => ({ value: String(p.id), label: p.name })),
              ]}
            />
            <FormSelect
              label="نوع الاتصال"
              value={service}
              onChange={(v) => setService(v as ServiceType)}
              options={[
                { value: "hotspot", label: "Hotspot" },
                { value: "pppoe", label: "PPPoE" },
                { value: "any", label: "كلا النوعين" },
              ]}
            />
            <ExpiryInput
              label="انتهاء الحسابات بدون تاريخ"
              value={expiresAt}
              onChange={setExpiry}
            />
          </div>
          <label className="file-field">
            ملف الحسابات CSV أو SQL
            <input
              type="file"
              accept=".csv,.sql,.txt"
              disabled={busy}
              onChange={(e) => void readFile(e.target.files?.[0], "import")}
            />
          </label>
          <div className="switch-row">
            <span id="import-update-label">
              تحديث الحساب المكرر في هذه الشبكة
              <small>حسابات الشبكات الأخرى تُتخطّى دائماً؛ لا يتغير اسم مستخدم أي حساب.</small>
            </span>
            <Switch
              aria-labelledby="import-update-label"
              checked={update}
              onCheckedChange={setUpdate}
            />
          </div>
          {accounts.length > 0 && (
            <>
              <div className="import-summary">
                <b>{plan.add.length} جديد</b>
                <b>{plan.update.length} تحديث</b>
                <span>{plan.skipped + skipped} متخطّى</span>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>اسم المستخدم</th>
                      <th>الاسم</th>
                      <th>الجوال</th>
                      <th>الانتهاء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.slice(0, 10).map((a) => (
                      <tr key={a.username}>
                        <td dir="ltr">{a.username}</td>
                        <td>{a.name || "—"}</td>
                        <td>{a.mobile || "—"}</td>
                        <td dir="ltr">{a.expiresAt || expiresAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <small>
                معاينة أول {Math.min(10, accounts.length)} من {accounts.length} حساب. كلمات المرور
                لا تُعرض.
              </small>
            </>
          )}
          <button
            className="primary-button"
            disabled={
              busy ||
              !managerId ||
              !packageId ||
              !accounts.length ||
              (!plan.add.length && !plan.update.length)
            }
            onClick={() =>
              void run(async () => {
                const result = await importAccounts({
                  managerId,
                  packageId,
                  service,
                  expiresAt,
                  update,
                  accounts,
                });
                if (!result.ok) {
                  setError(result.error);
                  return;
                }
                setMessage(
                  `تم الاستيراد: ${result.added} جديد، ${result.updated} تحديث، ${result.skipped + skipped} متخطّى.`,
                );
                setAccounts([]);
              })
            }
          >
            <FileUp size={17} /> {busy ? "جارٍ التنفيذ…" : "تأكيد استيراد الحسابات"}
          </button>
        </div>
      </section>
    </DashboardShell>
  );
}
