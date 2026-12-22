import { useState } from "react";
import { Check, DatabaseBackup, Link2, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import type { PlatformSettings } from "./data";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { FormSelect } from "./ui";

const tabs = [
  { id: "identity", label: "النظام والهوية", icon: SlidersHorizontal },
  { id: "link", label: "ربط MikroTik والريديس", icon: Link2 },
  { id: "security", label: "الأمان", icon: ShieldCheck },
  { id: "backup", label: "قواعد البيانات والنسخ الاحتياطي", icon: DatabaseBackup },
] as const;
type TabId = (typeof tabs)[number]["id"];

export function SettingsPage() {
  const { settings, updateSettings } = useDemo();
  const [tab, setTab] = useState<TabId>("identity");
  const [draft, setDraft] = useState<PlatformSettings>(settings);
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<PlatformSettings>) => {
    setDraft({ ...draft, ...patch });
    setSaved(false);
  };
  const whole = (value: string, min: number) => Math.max(min, Math.floor(Number(value)) || min);
  return (
    <DashboardShell title="إعدادات النظام">
      <PageHeading title="إعدادات النظام" description="كل إعدادات المنصة في مكان واحد." />
      <div className="settings-tabs">
        {tabs.map((t) => (
          <button key={t.id} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            <t.icon size={15} />
            {t.label}
          </button>
        ))}
      </div>
      <section className="panel settings-panel">
        <form
          className="edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            updateSettings(draft);
            setSaved(true);
          }}
        >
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
                    minLength={20}
                    title="20 حرفاً على الأقل"
                    value={draft.ipsecSecret}
                    onChange={(e) => set({ ipsecSecret: e.target.value.trim() })}
                  />
                </label>
                <label>
                  منفذ SSTP على الخادم
                  <input
                    required
                    type="number"
                    min={1}
                    max={65535}
                    dir="ltr"
                    value={draft.sstpPort}
                    onChange={(e) => set({ sstpPort: Math.min(65535, whole(e.target.value, 1)) })}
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
                  <input
                    required
                    type="number"
                    min={1}
                    max={65535}
                    dir="ltr"
                    value={draft.coaPort}
                    onChange={(e) => set({ coaPort: Math.min(65535, whole(e.target.value, 1)) })}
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
                <label>
                  إغلاق الجلسة بعد الخمول (دقيقة)
                  <input
                    required
                    type="number"
                    min={5}
                    dir="ltr"
                    value={draft.sessionMinutes}
                    onChange={(e) => set({ sessionMinutes: whole(e.target.value, 5) })}
                  />
                </label>
                <label>
                  قفل الحساب بعد محاولات خاطئة
                  <input
                    required
                    type="number"
                    min={3}
                    dir="ltr"
                    value={draft.lockAfterAttempts}
                    onChange={(e) => set({ lockAfterAttempts: whole(e.target.value, 3) })}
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
                <strong>radius_db</strong> لـ FreeRADIUS فقط. القاعدتان غير مربوطتين بعد.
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
                  <input
                    required
                    type="number"
                    min={7}
                    dir="ltr"
                    value={draft.sessionLogDays}
                    onChange={(e) => set({ sessionLogDays: whole(e.target.value, 7) })}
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
