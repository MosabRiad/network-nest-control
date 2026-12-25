import { useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BadgeCheck,
  Check,
  Copy,
  DatabaseBackup,
  Download,
  Link2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import type { PlatformSettings } from "./data";
import { DashboardShell, PageHeading } from "./shell";
import { confirmAction } from "./confirm-action";
import {
  backupError,
  hourLabel,
  isoToday,
  licenseView,
  managerSummary,
  MAX_CARD_DELETE_DAYS,
  networkSettingsOf,
  RESTORE_WORD,
  type BackupFile,
} from "./rules";
import { useDemo } from "./store";
import { Badge, FormSelect, NumberInput, Tabs, saveFile } from "./ui";

const tabs = [
  { id: "identity", label: "النظام والهوية", icon: SlidersHorizontal },
  { id: "link", label: "ربط MikroTik والريديس", icon: Link2 },
  { id: "security", label: "الأمان", icon: ShieldCheck },
  { id: "backup", label: "قواعد البيانات والنسخ الاحتياطي", icon: DatabaseBackup },
] as const;
type TabId = (typeof tabs)[number]["id"];

export function SettingsPage() {
  const { settings, updateSettings, session } = useDemo();
  const [tab, setTab] = useState<TabId>("identity");
  const [draft, setDraft] = useState<PlatformSettings>(settings);
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<PlatformSettings>) => {
    setDraft({ ...draft, ...patch });
    setSaved(false);
  };
  if (session.user?.role === "manager" || session.label !== null) return <NetworkSettings />;
  return (
    <DashboardShell title="إعدادات النظام">
      <PageHeading title="إعدادات النظام" description="كل إعدادات المنصة في مكان واحد." />
      <Tabs
        className="page-tabs"
        label="أقسام الإعدادات"
        value={tab}
        onChange={setTab}
        items={tabs.map((t) => ({ value: t.id, label: t.label, icon: t.icon }))}
      />
      <section className="panel settings-panel polished-settings">
        <form
          className="edit-form settings-form"
          onSubmit={(e) => {
            e.preventDefault();
            confirmAction("حفظ إعدادات النظام", "ستُطبق الإعدادات الجديدة على المنصة.", () => {
              updateSettings(draft);
              setSaved(true);
            });
          }}
        >
          <div className="settings-section-heading" key={tab}>
            <SlidersHorizontal size={23} /><div><h2>{tabs.find((t) => t.id === tab)?.label}</h2><p>إعدادات مرتّبة حسب القسم المختار</p></div>
          </div>
          {tab === "identity" && (
            <>
              <label>
                اسم المنصة
                <input
                  required
                  value={draft.platformName}
                  onChange={(e) => set({ platformName: e.target.value })}
                />
              </label>
              <label>
                الدومين الرئيسي
                <input
                  required
                  dir="ltr"
                  value={draft.domain}
                  onChange={(e) => set({ domain: e.target.value.trim() })}
                />
              </label>
              <label>
                المنطقة الزمنية
                <input
                  required
                  dir="ltr"
                  value={draft.timezone}
                  onChange={(e) => set({ timezone: e.target.value })}
                />
              </label>
              <div className="form-field">
                <span>اللغة والمظهر</span>
                <div className="readonly-field">العربية — مظهر نهاري</div>
              </div>
            </>
          )}
          {tab === "link" && (
            <>
              <div className="form-grid">
                <label>
                  عنوان خادم النفق (الذي تتصل به الراوترات)
                  <input
                    required
                    dir="ltr"
                    value={draft.vpnHost}
                    onChange={(e) => set({ vpnHost: e.target.value.trim() })}
                  />
                </label>
                <label>
                  عنوان IPv4 للخادم (VPS)
                  <input
                    required
                    dir="ltr"
                    pattern="\d{1,3}(\.\d{1,3}){3}"
                    title="عنوان IPv4 مثل 191.45.12.60"
                    value={draft.vpsIp}
                    onChange={(e) => set({ vpsIp: e.target.value.trim() })}
                  />
                </label>
              </div>
              <div className="form-grid">
                <label>
                  مفتاح IPsec لخادم L2TP (كما في ملف الخادم)
                  <input
                    dir="ltr"
                    type="password"
                    autoComplete="off"
                    minLength={8}
                    title="8 أحرف على الأقل، كما هو في ملف الخادم"
                    value={draft.ipsecSecret}
                    onChange={(e) => set({ ipsecSecret: e.target.value.trim() })}
                  />
                </label>
                <label>
                  منفذ SSTP على الخادم
                  <NumberInput
                    required
                    min={1}
                    max={65535}
                    dir="ltr"
                    value={draft.sstpPort}
                    onChange={(v) => set({ sstpPort: v })}
                  />
                </label>
              </div>
              <div className="form-grid">
                <label>
                  عنوان الريديس داخل النفق
                  <input
                    required
                    dir="ltr"
                    pattern="\d{1,3}(\.\d{1,3}){3}"
                    title="عنوان IPv4 مثل 10.143.0.1"
                    value={draft.radiusIp}
                    onChange={(e) => set({ radiusIp: e.target.value.trim() })}
                  />
                </label>
                <label>
                  منفذ CoA
                  <NumberInput
                    required
                    min={1}
                    max={65535}
                    dir="ltr"
                    value={draft.coaPort}
                    onChange={(v) => set({ coaPort: v })}
                  />
                </label>
              </div>
              <div className="form-grid">
                <FormSelect
                  label="تحديث الجلسات كل"
                  value={draft.interim}
                  onChange={(interim) => set({ interim })}
                  options={[
                    { value: "1m", label: "دقيقة" },
                    { value: "3m", label: "3 دقائق" },
                    { value: "5m", label: "5 دقائق" },
                    { value: "10m", label: "10 دقائق" },
                  ]}
                />
                <FormSelect
                  label="النفق الافتراضي للسيرفرات الجديدة"
                  value={draft.defaultTunnel}
                  onChange={(v) => set({ defaultTunnel: v === "sstp" ? "sstp" : "l2tp" })}
                  options={[
                    { value: "l2tp", label: "L2TP/IPsec" },
                    { value: "sstp", label: "SSTP" },
                  ]}
                />
              </div>
              <div className="info-box">
                لكل سيرفر حساب نفق ومفتاح RADIUS خاصان به وحساب API محدود الصلاحية لا يقبل الاتصال
                إلا من عنوان الريديس داخل النفق. مفتاح IPsec واحد لخادم النفق، ومنفذ 443 على الخادم
                مخصص للموقع لذلك يعمل SSTP على منفذ آخر.
              </div>
            </>
          )}
          {tab === "security" && (
            <>
              <div className="form-grid">
                <div className="info-box" role="note">
                  تبقى الجلسة محفوظة بعد تحديث الصفحة، ويُسجَّل الخروج تلقائياً بعد ساعة كاملة من عدم
                  النشاط.
                </div>
                <label>
                  قفل الحساب بعد محاولات خاطئة
                  <NumberInput
                    required
                    min={3}
                    dir="ltr"
                    value={draft.lockAfterAttempts}
                    onChange={(v) => set({ lockAfterAttempts: v })}
                  />
                </label>
              </div>
              <div className="switch-row">
                <span id="two-factor-label">
                  التحقق بخطوتين للمدراء
                  <small>رمز إضافي عند تسجيل الدخول.</small>
                </span>
                <Switch
                  dir="ltr"
                  aria-labelledby="two-factor-label"
                  checked={draft.twoFactor}
                  onCheckedChange={(twoFactor) => set({ twoFactor })}
                />
              </div>
            </>
          )}
          {tab === "backup" && (
            <>
              <div className="info-box">
                <strong>platform_db</strong> للمدراء والسيرفرات والإعدادات، و
                <strong>radius_db</strong> لـ FreeRADIUS فقط. لتنزيل نسخة كاملة أو استعادتها أو
                استيراد حسابات من ريديس آخر افتح{" "}
                <Link to="/backup" className="text-link">
                  صفحة النسخ الاحتياطي والاستيراد
                </Link>
                .
              </div>
              <div className="form-grid">
                <FormSelect
                  label="النسخ الاحتياطي"
                  value={draft.backupSchedule}
                  onChange={(backupSchedule) => set({ backupSchedule })}
                  options={[
                    { value: "daily", label: "يومياً" },
                    { value: "weekly", label: "أسبوعياً" },
                    { value: "off", label: "متوقف" },
                  ]}
                />
                <label>
                  الاحتفاظ بسجل الجلسات (يوم)
                  <NumberInput
                    required
                    min={7}
                    dir="ltr"
                    value={draft.sessionLogDays}
                    onChange={(v) => set({ sessionLogDays: v })}
                  />
                </label>
              </div>
            </>
          )}
          <button className="primary-button" type="submit">
            <Check size={17} />
            حفظ الإعدادات
          </button>
          {saved && <p className="form-success">تم حفظ الإعدادات.</p>}
        </form>
      </section>
    </DashboardShell>
  );
}

const END_HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function NetworkSettings() {
  const { managers } = useDemo();
  const owner = managers[0];
  // The side menu opens each section: /settings (policies) or /settings?tab=backup.
  const backup = useRouterState({
    select: (s) => (s.location.search as Record<string, unknown>)["tab"] === "backup",
  });
  return (
    <DashboardShell title={backup ? "النسخ الاحتياطي" : "إعدادات النظام"}>
      <PageHeading
        title={backup ? "النسخ الاحتياطي" : "سياسات الشبكة"}
        description={
          backup
            ? `نسخة من سجلات ${owner?.network ?? "شبكتك"} فقط: تنزيلها أو استعادتها.`
            : `إعدادات ${owner?.network ?? "شبكتك"} لجميع المشتركين والكروت.`
        }
      />
      {backup ? <NetworkBackupTab /> : <NetworkPolicy />}
    </DashboardShell>
  );
}

/** The network's licence as its own page of the side menu. */
export function LicensePage() {
  return (
    <DashboardShell title="الترخيص">
      <PageHeading title="الترخيص" description="رقم رخصة شبكتك وحالتها وحدّها وتواريخها." />
      <LicenseTab />
    </DashboardShell>
  );
}

function NetworkPolicy() {
  const { managers, saveNetworkSettings } = useDemo();
  const owner = managers[0];
  const [draft, setDraft] = useState(networkSettingsOf(owner));
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const set = (patch: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setNotice("");
  };
  return (
      <section className="panel settings-panel polished-settings">
        <form
          className="edit-form settings-form"
          onSubmit={async (e) => {
            e.preventDefault();
            confirmAction("حفظ إعدادات الشبكة", "ستُطبق سياسة الاتصال والانتهاء والحذف على الشبكة. حذف الكروت المنتهية نهائي.", async () => {
            setPending(true);
            setNotice("");
            setError("");
            try {
              const result = await saveNetworkSettings(draft);
              if (result.ok) setNotice("تم حفظ إعدادات الشبكة.");
              else setError(result.error);
            } catch {
              setError("تعذّر الاتصال بالخادم. أعد المحاولة.");
            } finally {
              setPending(false);
            }
            });
          }}
        >
          <div className="settings-section-heading"><SlidersHorizontal size={23} /><div><h2>سياسات الشبكة</h2><p>الاتصال، انتهاء الاشتراكات وتنظيف الكروت</p></div></div>
          <div className="form-grid network-settings-grid">
            <label>
              فصل عند عدم الاستخدام (دقيقة)
              <NumberInput
                required
                min={0}
                max={1440}
                dir="ltr"
                value={draft.idleMinutes}
                onChange={(idleMinutes) => set({ idleMinutes })}
              />
              <small className="field-hint">
                0 = بلا فصل. يقبل دقيقة واحدة ويُطبق على جميع مشتركي وكروت الشبكة.
              </small>
            </label>
            <div className="form-field">
              <FormSelect
                label="انتهاء اشتراك المشترك الساعة"
                value={draft.endHour === null ? "none" : String(draft.endHour)}
                onChange={(v) => set({ endHour: v === "none" ? null : Number(v) })}
                options={[
                  { value: "none", label: "بلا ساعة موحّدة" },
                  ...END_HOURS.map((h) => ({ value: String(h), label: hourLabel(h) })),
                ]}
              />
              <small className="field-hint">
                عند إضافة مشترك أو تجديده ينتهي اشتراكه في هذه الساعة من يوم الانتهاء. لا يغيّر
                الكروت ولا الاشتراكات الأقصر من يوم.
              </small>
            </div>
            <label>
              حذف الكرت بعد انتهاء صلاحيته (يوم)
              <NumberInput
                required
                min={1}
                max={MAX_CARD_DELETE_DAYS}
                dir="ltr"
                value={draft.cardDeleteDays}
                onChange={(cardDeleteDays) => set({ cardDeleteDays })}
              />
              <small className="field-hint">
                من 1 إلى {MAX_CARD_DELETE_DAYS} يوماً. يُحذف الكرت نهائياً بعد هذه الأيام حتى لا
                تمتلئ قاعدة البيانات.
              </small>
            </label>
            <label>
              حذف الكرت بعد انتهاء وقته (يوم)
              <NumberInput
                required
                min={1}
                max={MAX_CARD_DELETE_DAYS}
                dir="ltr"
                value={draft.cardQuotaDeleteDays}
                onChange={(cardQuotaDeleteDays) => set({ cardQuotaDeleteDays })}
              />
              <small className="field-hint">
                من 1 إلى {MAX_CARD_DELETE_DAYS} يوماً. تُحسب الأيام من آخر اتصال للكرت الذي استهلك
                وقته كله.
              </small>
            </label>
          </div>
          <div className="switch-row">
            <span id="purge-history-label">
              حذف سجل الجلسات والتفعيل عند حذف مشترك أو كرت
              <small>
                يُمسح مع الحساب استهلاكه ووقته وتاريخ أول دخول له. وفي كل الأحوال يبدأ أي حساب جديد
                بنفس الاسم من الصفر دون أن يرث شيئاً من الحساب المحذوف.
              </small>
            </span>
            <Switch
              dir="ltr"
              aria-labelledby="purge-history-label"
              checked={draft.purgeHistory}
              onCheckedChange={(purgeHistory) => set({ purgeHistory })}
            />
          </div>
          <div className="info-box">
            يُغلق الراوتر جلسة الجهاز عند توقف استخدام الإنترنت للمدة المحددة. يصل التغيير
            للجلسات عند تسجيل الدخول التالي؛ لا يغير مدة اشتراك الحساب.
          </div>
          <button className="primary-button" disabled={pending || !owner} type="submit">
            <Check size={17} />
            {pending ? "جارٍ الحفظ…" : "حفظ الإعدادات"}
          </button>
          {notice && (
            <p className="form-success" role="status">
              {notice}
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </form>
      </section>
  );
}

/** The network's licence: its fixed number, state, limit and dates. */
function LicenseTab() {
  const { managers, plans, servers, subscribers } = useDemo();
  const owner = managers[0];
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  if (!owner) return null;
  const today = isoToday();
  const { plan, status } = managerSummary(owner, plans, servers, subscribers, today);
  const license = licenseView(owner, plan, status, today);
  const tone = license.state === "running" || license.state === "full" ? "success" : "danger";
  return (
    <section className="panel license-panel" aria-label="ترخيص الشبكة">
      <div className="license-head">
        <span className="icon-tile teal">
          <BadgeCheck size={22} />
        </span>
        <div>
          <small>رقم الرخصة</small>
          <strong dir="ltr" data-testid="license-number">
            {license.number}
          </strong>
        </div>
        <button
          type="button"
          className="secondary-button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(license.number);
              setCopied("done");
            } catch {
              setCopied("failed");
            }
          }}
        >
          {copied === "done" ? <Check size={16} /> : <Copy size={16} />}
          {copied === "done" ? "تم النسخ" : copied === "failed" ? "تعذّر النسخ" : "نسخ الرقم"}
        </button>
      </div>
      <dl className="license-grid">
        <div>
          <dt>الحالة</dt>
          <dd>
            <Badge tone={tone}>{license.label}</Badge>
          </dd>
        </div>
        <div>
          <dt>حد المشتركين</dt>
          <dd>
            {license.limit > 0 ? (
              <>
                <b dir="ltr">{license.limit.toLocaleString("en-US")}</b> متصل في اللحظة
              </>
            ) : (
              "بلا حد"
            )}
          </dd>
        </div>
        <div>
          <dt>تاريخ البدء</dt>
          <dd dir="ltr">{license.startedAt ?? "—"}</dd>
        </div>
        <div>
          <dt>تاريخ الانتهاء</dt>
          <dd dir="ltr">{license.expiresAt}</dd>
        </div>
        <div>
          <dt>الأيام المتبقية</dt>
          <dd>
            <b dir="ltr">{license.daysLeft.toLocaleString("en-US")}</b> يوم
          </dd>
        </div>
        <div>
          <dt>الشبكة</dt>
          <dd>{owner.network}</dd>
        </div>
      </dl>
      <p className="license-note">
        رقم الرخصة ثابت لشبكتك ولا يتغير. اذكره لإدارة المنصة عند التجديد أو طلب الدعم.
      </p>
    </section>
  );
}

/** The network's own backup: download its records, or replace them from a file. */
function NetworkBackupTab() {
  const { session, exportNetworkBackup, restoreNetworkBackup } = useDemo();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [file, setFile] = useState<{ name: string; value: BackupFile } | null>(null);
  const [word, setWord] = useState("");
  const kind = session.live ? "network" : "network-panel";
  const run = async (action: () => Promise<void>) => {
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
  };
  const count = (name: string) => (file?.value.tables[name]?.length ?? 0).toLocaleString("en-US");
  return (
    <>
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
              <DatabaseBackup size={20} /> تنزيل نسخة من شبكتي
            </h2>
          </div>
          <div className="backup-body">
            <p>ملف JSON فيه باقات شبكتك ومشتركوها ودفعات الكروت والكروت والتصميمات فقط.</p>
            <div className="info-box">
              <ShieldAlert size={18} /> يحتوي الملف على كلمات مرور المشتركين والكروت. احتفظ به في
              مكان آمن. لا يشمل سجل الجلسات والاستهلاك ولا إعدادات السيرفرات.
            </div>
            <button
              className="primary-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const result = await exportNetworkBackup();
                  if (!result.ok) {
                    setError(result.error);
                    return;
                  }
                  saveFile(
                    `karty-network-${new Date().toISOString().slice(0, 10)}.json`,
                    new Blob([result.json], { type: "application/json" }),
                  );
                  setMessage("تم تجهيز نسخة الشبكة وتنزيلها.");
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
              الاستعادة تستبدل باقات شبكتك ومشتركيها وكروتها وتصميماتها بما في الملف، ولا تمس أي
              شبكة أخرى. خذ نسخة أولاً.
            </p>
            <label className="file-field">
              ملف النسخة (JSON)
              <input
                type="file"
                accept="application/json,.json"
                onChange={async (e) => {
                  const picked = e.target.files?.[0];
                  setFile(null);
                  setWord("");
                  setError("");
                  setMessage("");
                  if (!picked) return;
                  if (picked.size > 50_000_000) return setError("الملف أكبر من الحجم المسموح.");
                  try {
                    const value: unknown = JSON.parse(await picked.text());
                    const problem = backupError(value, kind);
                    if (problem) return setError(problem);
                    setFile({ name: picked.name, value: value as BackupFile });
                  } catch {
                    setError("تعذّرت قراءة الملف. اختر ملف JSON نزّلته من هذه الصفحة.");
                  }
                }}
              />
            </label>
            {file && (
              <>
                <dl className="detail-grid">
                  <dt>أُخذت في</dt>
                  <dd dir="ltr">{file.value.exportedAt.slice(0, 16).replace("T", " ")}</dd>
                  <dt>الباقات</dt>
                  <dd dir="ltr">{count("packages")}</dd>
                  <dt>المشتركون والكروت</dt>
                  <dd dir="ltr">{count("subscribers")}</dd>
                  <dt>دفعات الكروت</dt>
                  <dd dir="ltr">{count("card_batches")}</dd>
                  <dt>التصميمات</dt>
                  <dd dir="ltr">{count("card_designs")}</dd>
                </dl>
                <label>
                  اكتب <span dir="ltr">{RESTORE_WORD}</span> لتأكيد استبدال سجلات شبكتك
                  <input
                    dir="ltr"
                    autoComplete="off"
                    value={word}
                    onChange={(e) => setWord(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="danger-button primary-button"
                  disabled={busy || word !== RESTORE_WORD}
                  onClick={() =>
                    void run(async () => {
                      const result = await restoreNetworkBackup(file.value, word);
                      if (!result.ok) {
                        setError(result.error);
                        return;
                      }
                      setFile(null);
                      setWord("");
                      setMessage("تمت استعادة سجلات شبكتك من النسخة.");
                    })
                  }
                >
                  <Upload size={17} /> {busy ? "جارٍ الاستعادة…" : "استعادة النسخة"}
                </button>
              </>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
