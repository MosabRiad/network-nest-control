import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowRight, UserX } from "lucide-react";
import {
  SERVICE_LABEL,
  addMinutes,
  atEndHour,
  durationLabel,
  isoNow,
  normalizeMac,
  timeLabel,
  type Manager,
  type ServiceType,
} from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo, type SubscriberInput } from "./store";
import { asInput } from "./subscribers";
import { EmptyState, FormSelect, NumberInput } from "./ui";

const services: ServiceType[] = ["any", "hotspot", "pppoe"];

/** A new period's end, moved to the hour the network ends its subscriptions at. */
const endFor = (
  managers: Manager[],
  managerId: number,
  from: string,
  minutes: number,
  timeZone: string,
) =>
  atEndHour(
    addMinutes(from, minutes),
    managers.find((m) => m.id === managerId)?.endHour,
    timeZone,
    minutes,
  );

/** Adding a subscriber or editing one: a page of its own, opened from the subscribers list. */
export function SubscriberFormPage() {
  const { managers, packages, subscribers, session, settings } = useDemo();
  const { id, network } = useSearch({ from: "/subscriber" });
  const navigate = useNavigate();
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const existing =
    id === undefined ? undefined : subscribers.find((s) => s.id === id && s.batchId === null);
  // The fields start from the records as they were when the page opened; refreshes never retype them.
  const [start] = useState<SubscriberInput | null>(() => {
    if (existing) return asInput(existing);
    if (id !== undefined) return null;
    const managerId =
      (ownerView ? undefined : managers.find((m) => m.id === network)?.id) ?? managers[0]?.id;
    if (managerId === undefined) return null;
    const first = packages.find((p) => p.managerId === managerId);
    return {
      id: null,
      managerId,
      packageId: first?.id ?? 0,
      serverId: null,
      service: "any",
      username: "",
      password: "",
      firstName: "",
      lastName: "",
      sessions: 1,
      mac: "",
      expiresAt: endFor(managers, managerId, isoNow(), first?.validMinutes ?? 43_200, settings.timezone),
      suspended: false,
      mobile: "",
      address: "",
      notes: "",
      staticIp: "",
    };
  });
  const back = () => void navigate({ to: "/subscribers" });
  const title = start?.id == null ? "إضافة مشترك" : `تعديل ${start.username}`;
  return (
    <DashboardShell title={title}>
      <PageHeading
        title={title}
        description="يُكتب الحساب في الريديس فور الحفظ ويستطيع المشترك الدخول من راوترات الشبكة."
      >
        <Link to="/subscribers" className="secondary-button">
          <ArrowRight size={17} />
          العودة إلى قائمة المشتركين
        </Link>
      </PageHeading>
      <section className="panel form-page">
        {start ? (
          <SubscriberForm start={start} onClose={back} />
        ) : (
          <EmptyState
            icon={UserX}
            title="هذا المشترك غير موجود"
            text="ربما حُذف الحساب، أو أنه ليس من حسابات هذه الشبكة."
          >
            <Link to="/subscribers" className="primary-button">
              قائمة المشتركين
            </Link>
          </EmptyState>
        )}
      </section>
    </DashboardShell>
  );
}

function SubscriberForm({ start, onClose }: { start: SubscriberInput; onClose: () => void }) {
  const { managers, servers, packages, subscribers, session, saveSubscriber } = useDemo();
  const [draft, setDraft] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const isNew = start.id === null;
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const own = packages.filter((p) => p.managerId === draft.managerId);
  const routers = servers.filter((s) => s.managerId === draft.managerId);
  const set = (patch: Partial<SubscriberInput>) => setDraft((d) => ({ ...d, ...patch }));
  const selectedPackage = packages.find((p) => p.id === draft.packageId);
  const pickPackage = (packageId: number, managerId = draft.managerId) => {
    set({ packageId, managerId, expiresAt: managers.find((m) => m.id === managerId)?.expiresAt ?? draft.expiresAt });
  };
  return (
    <form
      className="edit-form page-form"
      onSubmit={(e) => {
        e.preventDefault();
        const mac = draft.mac.trim() === "" ? "" : normalizeMac(draft.mac);
        if (draft.mac.trim() !== "" && mac === "") {
          setError("الماك أدرس غير صحيح. مثال: AA:BB:CC:DD:EE:FF");
          return;
        }
        // A subscriber added a moment ago gets its saved number once the server answers; the
        // username never changes, so it names the account whatever number the page opened with.
        const id = isNew
          ? null
          : (subscribers.find((s) => s.username === start.username)?.id ?? start.id);
        const problem = saveSubscriber({
          ...draft,
          id,
          mac,
          username: draft.username.trim(),
          staticIp: draft.staticIp.trim(),
        });
        if (problem) setError(problem);
        else onClose();
      }}
    >
      {own.length === 0 && (
        <div className="info-box">
          لا توجد باقات لهذه الشبكة بعد.{" "}
          <Link to="/packages" className="text-link">
            أضف باقة أولاً
          </Link>
        </div>
      )}
      <fieldset className="form-section">
        <legend>الحساب والاشتراك</legend>
        <div className="form-grid">
          <label>
            اسم المستخدم
            <input
              required
              dir="ltr"
              autoComplete="off"
              disabled={!isNew}
              minLength={4}
              maxLength={10}
              value={draft.username}
              onChange={(e) => set({ username: e.target.value })}
            />
          </label>
          <label>
            كلمة المرور
            <input
              required
              dir="ltr"
              autoComplete="off"
              minLength={2}
              maxLength={7}
              value={draft.password}
              onChange={(e) => set({ password: e.target.value })}
            />
          </label>
          {!ownerView && isNew && (
            <FormSelect
              label="تابع إلى (الشبكة)"
              value={String(draft.managerId)}
              onChange={(v) => {
                const managerId = Number(v);
                const first = packages.find((p) => p.managerId === managerId);
                set({ serverId: null });
                pickPackage(first?.id ?? 0, managerId);
              }}
              options={managers.map((m) => ({ value: String(m.id), label: m.network }))}
            />
          )}
          <FormSelect
            label="الباقة"
            value={String(draft.packageId)}
            onChange={(v) => pickPackage(Number(v))}
            options={own.map((p) => ({
              value: String(p.id),
              label: p.name,
            }))}
          />
          <FormSelect
            label="الحالة"
            value={draft.suspended ? "stopped" : "active"}
            onChange={(v) => set({ suspended: v === "stopped" })}
            options={[
              { value: "active", label: "مفعّل" },
              { value: "stopped", label: "موقوف" },
            ]}
          />
          <div className="package-validity-note info-box">
            <strong>الصلاحية من الباقة: {durationLabel(selectedPackage?.validMinutes ?? 0)}</strong>
            <span>تبدأ من أول دخول وتستمر حتى أثناء انقطاع الاتصال. وقت الاتصال: {timeLabel(selectedPackage?.timeMinutes ?? 0)}.</span>
          </div>
        </div>
      </fieldset>
      <fieldset className="form-section">
        <legend>الملف الشخصي</legend>
        <div className="form-grid">
          <label>
            الاسم الأول
            <input
              required
              value={draft.firstName}
              onChange={(e) => set({ firstName: e.target.value })}
            />
          </label>
          <label>
            اسم العائلة
            <input value={draft.lastName} onChange={(e) => set({ lastName: e.target.value })} />
          </label>
          <label>
            الجوال
            <input
              dir="ltr"
              inputMode="tel"
              value={draft.mobile}
              onChange={(e) => set({ mobile: e.target.value })}
            />
          </label>
          <label>
            العنوان
            <input value={draft.address} onChange={(e) => set({ address: e.target.value })} />
          </label>
        </div>
        <label>
          ملاحظات
          <textarea
            rows={2}
            value={draft.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </label>
      </fieldset>
      <fieldset className="form-section">
        <legend>ربط الشبكة</legend>
        <div className="form-grid">
          <FormSelect
            label="نوع الاتصال"
            value={draft.service}
            onChange={(v) => set({ service: services.find((s) => s === v) ?? "any" })}
            options={services.map((s) => ({ value: s, label: SERVICE_LABEL[s] }))}
          />
          <FormSelect
            label="السيرفر (NAS)"
            value={draft.serverId === null ? "any" : String(draft.serverId)}
            onChange={(v) => set({ serverId: v === "any" ? null : Number(v) })}
            options={[
              { value: "any", label: "الدخول من أي سيرفر في الشبكة" },
              ...routers.map((s) => ({ value: String(s.id), label: `${s.name} فقط` })),
            ]}
          />
          <label>
            أقصى أجهزة متصلة معاً
            <NumberInput
              required
              min={1}
              max={50}
              dir="ltr"
              value={draft.sessions}
              onChange={(v) => set({ sessions: v })}
            />
          </label>
          <label>
            IP ثابت (اختياري)
            <input
              dir="ltr"
              inputMode="decimal"
              placeholder="10.10.0.25"
              value={draft.staticIp}
              onChange={(e) => set({ staticIp: e.target.value })}
            />
          </label>
          <label>
            قفل على ماك أدرس (اختياري)
            <input
              dir="ltr"
              placeholder="AA:BB:CC:DD:EE:FF"
              value={draft.mac}
              onChange={(e) => set({ mac: e.target.value })}
            />
          </label>
        </div>
      </fieldset>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="button-row form-actions">
        <button className="primary-button" type="submit" disabled={own.length === 0}>
          {isNew ? "حفظ المشترك" : "حفظ التعديل"}
        </button>
        <button className="secondary-button" type="button" onClick={onClose}>
          إلغاء
        </button>
      </div>
    </form>
  );
}
