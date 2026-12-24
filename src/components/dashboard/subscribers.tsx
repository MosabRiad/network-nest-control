import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  CalendarPlus,
  ChartLine,
  ChevronDown,
  Clock,
  FileSpreadsheet,
  Lock,
  LockOpen,
  Network,
  Pencil,
  PlugZap,
  RefreshCw,
  Repeat,
  Smartphone,
  Timer,
  Trash2,
  UserPlus,
  Users,
  Wifi,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import {
  SERVICE_LABEL,
  momentLabel,
  SUBSCRIBER_STATE_LABEL,
  addMinutes,
  connectionTimeLabel,
  durationLabel,
  expiryLabel,
  formatBytes,
  isoNow,
  isoToday,
  macMatches,
  normalizeMac,
  renewalPreview,
  speedLabel,
  atEndHour,
  type Manager,
  accountLeft,
  leftLabel,
  subscriberState,
  subscriberStats,
  permanentSubscribers,
  liveSessionCount,
  onlineSessionRows,
  monitoringState,
  timeLabel,
  timeLeft,
  toCsv,
  type MacSearch,
  type ServiceType,
  type Subscriber,
  type SubscriberState,
} from "./rules";
import { DashboardShell, PageHeading, SearchField } from "./shell";
import { useDemo, type SubscriberInput } from "./store";
import {
  Badge,
  EmptyState,
  ExpiryInput,
  FormSelect,
  Kpi,
  NumberInput,
  RouterRefresh,
  Tabs,
  saveFile,
  type Tone,
} from "./ui";
import { confirmAction } from "./confirm-action";
import { LatestSubscribers, NewSubscribersChart } from "./insights";

const n = (value: number) => value.toLocaleString("en-US");

const stateTone: Record<SubscriberState, Tone> = {
  online: "success",
  offline: "neutral",
  expired: "danger",
  suspended: "warning",
};

export const SUBSCRIBER_TABS = ["all", "online", "active", "suspended", "expired"] as const;
export type SubscriberTab = (typeof SUBSCRIBER_TABS)[number];

const tabLabel: Record<SubscriberTab, string> = {
  all: "المشتركين",
  online: "المتصلون الآن (Active)",
  active: "المفعّلين",
  suspended: "الموقوفين",
  expired: "المنتهي",
};

const inTab = (tab: SubscriberTab, state: SubscriberState) =>
  tab === "all" || (tab === "active" ? state === "online" || state === "offline" : tab === state);

const macModes: { value: MacSearch; label: string }[] = [
  { value: "full", label: "الماك كامل" },
  { value: "starts", label: "يبدأ بـ" },
  { value: "ends", label: "ينتهي بـ" },
];

/** The six figures of one network, or of all networks for the administration. */
export function SubscriberKpis({ list }: { list: Subscriber[] }) {
  const permanent = permanentSubscribers(list);
  const stats = subscriberStats(permanent, isoNow());
  return (
    <div className="kpi-grid">
      <Kpi label="المشتركين" value={n(stats.total)} icon={Users} tone="blue" />
      <Kpi label="المتصلين" value={n(liveSessionCount(permanent))} icon={Wifi} />
      <Kpi label="ينتهي اشتراكهم اليوم" value={n(stats.expiringToday)} icon={Timer} tone="orange" />
    </div>
  );
}

const download = (name: string, text: string) =>
  saveFile(name, new Blob([text], { type: "text/csv;charset=utf-8" }));

/** The fields of an account the form edits; readings of the router stay out. */
function asInput(s: Subscriber): SubscriberInput {
  const {
    onlineServerId: _o,
    ip: _i,
    usedBytes: _u,
    batchId: _b,
    lockMac: _l,
    usedSeconds: _s,
    firstUsedAt: _f,
    createdAt: _c,
    firstUse: _fu,
    startedAt: _st,
    ...rest
  } = s;
  return rest;
}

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

type QuickKind = "renew" | "expiry" | "mac" | "package" | "usage";

export function SubscribersPage() {
  const store = useDemo();
  const { managers, servers, packages, subscribers, session, settings } = store;
  const { tab: asked } = useSearch({ from: "/subscribers" });
  const navigate = useNavigate({ from: "/subscribers" });
  const tab = SUBSCRIBER_TABS.find((t) => t === asked) ?? "all";
  const overview = asked === "overview";
  const [quick, setQuick] = useState<{ kind: QuickKind; id: number } | null>(null);
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const own = ownerView ? managers[0] : undefined;
  const [network, setNetwork] = useState("all");
  const [q, setQ] = useState("");
  const [mac, setMac] = useState("");
  const [macMode, setMacMode] = useState<MacSearch>("full");
  const [picked, setPicked] = useState<number[]>([]);
  const [form, setForm] = useState<SubscriberInput | null>(null);
  const [removing, setRemoving] = useState<number[] | null>(null);
  const [kicked, setKicked] = useState<{ ok: boolean; text: string } | null>(null);
  const day = isoToday();
  // States are judged to the minute: an account that ended an hour ago is already expired.
  const today = isoNow();
  const kick = (ids: number[]) => confirmAction("فصل الجلسات المحددة", "سيتم فصل جميع الجلسات المفتوحة للحسابات المحددة. يمكنها العودة إذا لم تكن موقوفة.", async () => {
    setKicked(null);
    const result = await store.disconnectSubscribers(ids);
    setKicked(
      result.ok
        ? {
            ok: true,
            text:
              result.done > 0
                ? `تم فصل ${n(result.done)} جلسة. يستطيع المشترك الدخول من جديد ما لم يكن موقوفاً.`
                : "لا توجد جلسة مفتوحة لفصلها.",
          }
        : { ok: false, text: result.error },
    );
  });

  const scope = own?.id ?? (network === "all" ? undefined : Number(network));
  // Cards have their own pages; this one is for the permanent Hotspot and PPPoE accounts.
  const scoped = subscribers.filter(
    (s) => s.batchId === null && (scope === undefined || s.managerId === scope),
  );
  const word = q.trim().toLowerCase();
  const rows = (tab === "online" ? onlineSessionRows(scoped) : scoped).filter(
    (s) =>
      (tab === "online" || inTab(tab, subscriberState(s, today))) &&
      `${s.firstName} ${s.lastName} ${s.username} ${s.mobile}`.toLowerCase().includes(word) &&
      macMatches(s.mac || s.lastMac || "", mac, macMode),
  );
  const chosen = picked.filter((id) => rows.some((s) => s.id === id));
  const packageOf = (id: number) => packages.find((p) => p.id === id);
  const serverName = (id: number | null) =>
    id === null ? "أي سيرفر" : (servers.find((s) => s.id === id)?.name ?? "—");
  const networkOf = (id: number) => managers.find((m) => m.id === id)?.network ?? "—";

  const startNew = () => {
    const managerId = scope ?? managers[0]?.id;
    if (managerId === undefined) return;
    const first = packages.find((p) => p.managerId === managerId);
    setForm({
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
      expiresAt: endFor(managers, managerId, today, first?.validMinutes ?? 43_200, settings.timezone),
      suspended: false,
      mobile: "",
      address: "",
      notes: "",
      staticIp: "",
    });
  };

  const exportRows = () =>
    download(
      `subscribers-${day}.csv`,
      toCsv([
        [
          "الاسم",
          "اسم المستخدم",
          "كلمة المرور",
          "الشبكة",
          "الباقة",
          "الخدمة",
          "السيرفر",
          "الحالة",
          "الماك",
          "الموبايل",
          "الاستهلاك",
          "الوقت المستخدم",
          "انتهاء الاشتراك",
        ],
        ...rows.map((s) => [
          `${s.firstName} ${s.lastName}`.trim(),
          s.username,
          s.password,
          networkOf(s.managerId),
          packageOf(s.packageId)?.name ?? "",
          SERVICE_LABEL[s.service],
          serverName(s.serverId),
          SUBSCRIBER_STATE_LABEL[subscriberState(s, today)],
          s.mac || s.lastMac || "",
          s.mobile,
          formatBytes(s.usedBytes),
          connectionTimeLabel(s.usedSeconds),
          expiryLabel(s.expiresAt, settings.timezone),
        ]),
      ]),
    );

  const quickSub = quick ? subscribers.find((s) => s.id === quick.id) : undefined;
  const heading = overview
    ? "نظرة سريعة على المشتركين"
    : tab === "online"
      ? "المشتركون المتصلون الآن"
      : "قائمة المشتركين";
  return (
    <DashboardShell title={heading}>
      <PageHeading
        title={heading}
        description={
          overview
            ? "أرقام حسابات Hotspot و PPPoE الدائمة. البطاقات اليومية لها قسمها الخاص."
            : ownerView
              ? "مشتركو شبكتك على Hotspot و PPPoE: إضافة وتجديد وإيقاف."
              : "مشتركو كل الشبكات على Hotspot و PPPoE، مع حالة الاتصال والاستهلاك."
        }
      >
        {overview && (
          <Link to="/subscribers" className="secondary-button">
            <Users size={17} />
            قائمة المشتركين
          </Link>
        )}
        <button className="primary-button" onClick={startNew} disabled={managers.length === 0}>
          <UserPlus size={17} />
          إضافة مشترك
        </button>
      </PageHeading>
      {overview && (
        <>
          <SubscriberKpis list={scoped} />
          <div className="two-col">
            <NewSubscribersChart list={scoped} />
            <LatestSubscribers list={scoped} packages={packages} />
          </div>
        </>
      )}
      <RouterRefresh />
      {!overview && (
      <section className="panel">
        <Tabs
          className="panel-tabs"
          label="تصفية المشتركين"
          value={tab}
          onChange={(t) => {
            setPicked([]);
            void navigate({ to: ".", search: t === "all" ? {} : { tab: t }, replace: true });
          }}
          items={SUBSCRIBER_TABS.map((t) => ({
            value: t,
            label: tabLabel[t],
          }))}
        />
        <div className="table-toolbar subscriber-toolbar">
          <SearchField
            value={q}
            onChange={setQ}
            placeholder="ابحث بالاسم أو اسم المستخدم أو الموبايل"
          />
          <div className="search-field mac-field">
            <Network size={17} />
            <input
              dir="ltr"
              aria-label="بحث بالماك أدرس"
              placeholder="AA:BB:CC:DD:EE:FF"
              value={mac}
              onChange={(e) => setMac(e.target.value)}
            />
          </div>
          <div className="segmented" role="group" aria-label="طريقة مطابقة الماك">
            {macModes.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={macMode === m.value}
                onClick={() => setMacMode(m.value)}
              >
                {m.label}
              </button>
            ))}
          </div>
          {!ownerView && (
            <div style={{ width: 170 }}>
              <FormSelect
                label="تصفية حسب الشبكة"
                value={network}
                onChange={(v) => {
                  setNetwork(v);
                  setPicked([]);
                }}
                options={[
                  { value: "all", label: "كل الشبكات" },
                  ...managers.map((m) => ({ value: String(m.id), label: m.network })),
                ]}
              />
            </div>
          )}
          <button className="secondary-button" onClick={exportRows} disabled={rows.length === 0}>
            <FileSpreadsheet size={16} />
            تصدير Excel
          </button>
        </div>
        {chosen.length > 0 && (
          <div className="bulk-bar" role="group" aria-label="إجراءات على المحددين">
            <strong>تم تحديد {n(chosen.length)}</strong>
            <button
              className="secondary-button small-button"
              onClick={() => confirmAction("إيقاف الحسابات المحددة", "سيُمنع دخول الحسابات المحددة وتُفصل جلساتها المفتوحة.", () => {
                store.patchSubscribers(chosen, { suspended: true });
                setPicked([]);
              })}
            >
              إيقاف المحددين
            </button>
            <button
              className="secondary-button small-button"
              onClick={() => confirmAction("تفعيل الحسابات المحددة", "ستتمكن الحسابات المحددة من الدخول ضمن وقتها وصلاحيتها.", () => {
                store.patchSubscribers(chosen, { suspended: false });
                setPicked([]);
              })}
            >
              تفعيل المحددين
            </button>
            <button disabled={!store.can("disconnect")} className="secondary-button small-button" onClick={() => void kick(chosen)}>
              <PlugZap size={14} />
              فصل المحددين
            </button>
            <button disabled={!store.can("deleteAccounts")} className="danger-button small-button" onClick={() => setRemoving(chosen)}>
              حذف المحددين
            </button>
          </div>
        )}
        {kicked && (
          <p className={kicked.ok ? "form-success" : "form-error"} role="status" style={{ margin: "0 18px 12px" }}>
            {kicked.text}
          </p>
        )}
        <p className="table-count">اجمالي النتائج ({n(rows.length)}) صف</p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>
                  <Checkbox
                    aria-label="تحديد الكل"
                    checked={rows.length > 0 && chosen.length === rows.length}
                    onCheckedChange={(on) => setPicked(on === true ? rows.map((s) => s.id) : [])}
                  />
                </th>
                <th>إجراءات</th>
                <th>المشترك</th>
                {!ownerView && <th>الشبكة</th>}
                <th>الباقة</th>
                <th>الخدمة</th>
                <th>السيرفر</th>
                <th>الحالة</th>
                <th>الماك</th>
                <th>الاستهلاك</th>
                <th>الوقت</th>
                <th>انتهاء الاشتراك</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const state = subscriberState(s, today);
                const pkg = packageOf(s.packageId);
                const label = `${s.firstName} ${s.lastName}`.trim();
                return (
                  <tr key={s.sessionKey ?? s.id}>
                    <td>
                      <Checkbox
                        aria-label={`تحديد ${s.username}`}
                        checked={chosen.includes(s.id)}
                        onCheckedChange={(on) =>
                          setPicked(
                            on === true ? [...chosen, s.id] : chosen.filter((id) => id !== s.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <DropdownMenu dir="rtl">
                        <DropdownMenuTrigger asChild>
                          <button className="action-trigger" aria-label={`إجراءات ${s.username}`}>
                            إجراءات
                            <ChevronDown size={15} />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="action-menu">
                          <DropdownMenuItem
                            disabled={!pkg}
                            onSelect={() => setQuick({ kind: "renew", id: s.id })}
                          >
                            <RefreshCw size={16} />
                            تجديد الباقة
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setQuick({ kind: "expiry", id: s.id })}>
                            <Clock size={16} />
                            تعديل تاريخ الانتهاء
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() =>
                              confirmAction(s.suspended ? "تشغيل الحساب" : "إيقاف الحساب", `الحساب ${s.username} — ${s.suspended ? "السماح بالدخول مجدداً" : "منع الدخول وفصل الجلسات المفتوحة"}.`, () => store.patchSubscribers([s.id], { suspended: !s.suspended }))
                            }
                          >
                            {s.suspended ? <LockOpen size={16} /> : <Lock size={16} />}
                            {s.suspended ? "تشغيل الحساب" : "إيقاف التشغيل"}
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setForm(asInput(s))}>
                            <Pencil size={16} />
                            تعديل
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setQuick({ kind: "mac", id: s.id })}>
                            <Smartphone size={16} />
                            تعديل الماك
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setQuick({ kind: "package", id: s.id })}>
                            <Repeat size={16} />
                            تغيير الباقة
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setQuick({ kind: "usage", id: s.id })}>
                            <ChartLine size={16} />
                            سجل ومراقبة الاستهلاك
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={s.onlineServerId === null || !store.can("disconnect")}
                            onSelect={() => void kick([s.id])}
                          >
                            <PlugZap size={16} />
                            فصل الجلسة
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="danger-item"
                            disabled={!store.can("deleteAccounts")}
                            onSelect={() => setRemoving([s.id])}
                          >
                            <Trash2 size={16} />
                            حذف
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                    <td>
                      <div className="owner-cell">
                        <strong>{label}</strong>
                        <small dir="ltr">{s.username}</small>
                      </div>
                    </td>
                    {!ownerView && <td>{networkOf(s.managerId)}</td>}
                    <td>
                      <div className="owner-cell">
                        <strong>{pkg?.name ?? "—"}</strong>
                        {pkg && <small dir="ltr">{speedLabel(pkg)}</small>}
                      </div>
                    </td>
                    <td dir="ltr">{SERVICE_LABEL[s.service]}</td>
                    <td dir="ltr">{serverName(tab === "online" ? s.onlineServerId : s.serverId)}</td>
                    <td>
                      <Badge tone={stateTone[state]}>{SUBSCRIBER_STATE_LABEL[state]}</Badge>
                      {s.ip && (
                        <small className="cell-note ip-value" dir="ltr">
                          {s.ip}
                        </small>
                      )}
                    </td>
                    <td dir="ltr">{s.mac || s.lastMac || "—"}</td>
                    <td dir="ltr">{formatBytes(s.usedBytes)}</td>
                    <td>
                      <div className="owner-cell">
                        <strong>{connectionTimeLabel(s.usedSeconds)}</strong>
                        <small className="remaining-value">
                          المتبقي {leftLabel(accountLeft(s, pkg, today))}
                        </small>
                      </div>
                    </td>
                    <td className="date-cell" dir="ltr">
                      {expiryLabel(s.expiresAt, settings.timezone)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 &&
            (scoped.length ? (
              <EmptyState icon={Users} title="لا يوجد مشتركون يطابقون البحث" />
            ) : (
              <EmptyState
                icon={Users}
                title="لا يوجد مشتركون بعد"
                text="أضف مشتركاً على Hotspot أو PPPoE واختر باقته، فيُكتب حسابه في الريديس ويدخل من راوترات الشبكة."
              >
                <button
                  className="primary-button"
                  onClick={startNew}
                  disabled={managers.length === 0}
                >
                  <UserPlus size={17} />
                  إضافة مشترك
                </button>
              </EmptyState>
            ))}
        </div>
      </section>
      )}
      {quick && quickSub && (
        <QuickEdit
          key={`${quick.kind}-${quick.id}`}
          kind={quick.kind}
          sub={quickSub}
          onClose={() => setQuick(null)}
        />
      )}
      {form && <SubscriberForm key={form.id ?? "new"} start={form} onClose={() => setForm(null)} />}
      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>
            حذف {removing?.length === 1 ? "المشترك" : `${n(removing?.length ?? 0)} مشترك`}
          </DialogTitle>
          <DialogDescription>
            يُحذف الحساب من اللوحة ومن الريديس ولا يستطيع الدخول بعدها. لا يمكن التراجع.
          </DialogDescription>
          <div className="button-row">
            <button
              className="danger-button primary-button"
              onClick={() => {
                store.removeSubscribers(removing ?? []);
                setRemoving(null);
                setPicked([]);
              }}
            >
              تأكيد الحذف
            </button>
            <button className="secondary-button" onClick={() => setRemoving(null)}>
              إلغاء
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}

const services: ServiceType[] = ["any", "hotspot", "pppoe"];

const QUICK_TITLE: Record<QuickKind, string> = {
  renew: "تجديد الباقة",
  expiry: "تعديل تاريخ الانتهاء",
  mac: "تعديل الماك",
  package: "تغيير الباقة",
  usage: "سجل ومراقبة الاستهلاك",
};

/** One small window per quick action of the row menu. */
function QuickEdit({
  kind,
  sub,
  onClose,
}: {
  kind: QuickKind;
  sub: Subscriber;
  onClose: () => void;
}) {
  const store = useDemo();
  const { packages, servers, settings } = store;
  const [expiresAt, setExpiresAt] = useState(sub.expiresAt);
  const [mac, setMac] = useState(sub.mac);
  const [packageId, setPackageId] = useState(sub.packageId);
  const [error, setError] = useState<string | null>(null);
  const own = packages.filter((p) => p.managerId === sub.managerId);
  const pkg = packages.find((p) => p.id === sub.packageId);
  const state = subscriberState(sub, isoNow());
  const left = timeLeft(pkg, sub.usedSeconds);
  // The first session FreeRADIUS recorded; a connected account has logged in even before that.
  const firstLogin =
    sub.startedAt ?? sub.firstUsedAt ?? (sub.onlineServerId !== null ? sub.lastLoginAt : null);
  const period = pkg?.validMinutes ?? 43_200;
  const counted = renewalPreview(sub.expiresAt, period, isoNow());
  // The network's own end hour, when it set one.
  const hour = store.managers.find((m) => m.id === sub.managerId)?.endHour;
  const renewal = { ...counted, to: atEndHour(counted.to, hour, settings.timezone, period) };
  const save = () => {
    if (kind === "renew") {
      store.patchSubscribers([sub.id], { expiresAt: renewal.to });
      return onClose();
    }
    if (kind === "expiry") {
      store.patchSubscribers([sub.id], { expiresAt });
      return onClose();
    }
    const clean = mac.trim() === "" ? "" : normalizeMac(mac);
    if (kind === "mac" && mac.trim() !== "" && clean === "") {
      return setError("الماك أدرس غير صحيح. مثال: AA:BB:CC:DD:EE:FF");
    }
    const problem = store.saveSubscriber({
      ...asInput(sub),
      ...(kind === "mac" ? { mac: clean } : { packageId }),
    });
    if (problem) setError(problem);
    else onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl">
        <DialogTitle>{QUICK_TITLE[kind]}</DialogTitle>
        <DialogDescription>
          {`${sub.firstName} ${sub.lastName}`.trim()} · <span dir="ltr">{sub.username}</span>
        </DialogDescription>
        {kind === "usage" ? (
          <>
            <dl className="detail-grid">
              <dt>الحالة</dt>
              <dd>
                <Badge tone={stateTone[state]}>{monitoringState(sub, isoNow())}</Badge>
              </dd>
              <dt>الباقة</dt>
              <dd>{pkg ? `${pkg.name} — ${speedLabel(pkg)}` : "—"}</dd>
              <dt>البيانات المستهلكة</dt>
              <dd dir="ltr">{formatBytes(sub.usedBytes)}</dd>
              <dt>وقت الاتصال المستخدم</dt>
              <dd dir="ltr">{connectionTimeLabel(sub.usedSeconds)}</dd>
              <dt>المتبقي من وقت الاتصال</dt>
              <dd>{left === null ? "بلا حد" : connectionTimeLabel(left)}</dd>
              <dt>المتبقي حتى التوقف</dt>
              <dd>{leftLabel(accountLeft(sub, pkg, isoNow()))}</dd>
              <dt>أُضيف في</dt>
              <dd dir="ltr">{sub.createdAt}</dd>
              <dt>أول دخول</dt>
              <dd dir="ltr">
                {firstLogin ? momentLabel(firstLogin, settings.timezone) : "لم يدخل بعد"}
              </dd>
              <dt>آخر دخول</dt>
              <dd dir="ltr">
                {sub.lastLoginAt ? momentLabel(sub.lastLoginAt, settings.timezone) : "—"}
              </dd>
              <dt>انتهاء الاشتراك</dt>
              <dd dir="ltr">{expiryLabel(sub.expiresAt, settings.timezone)}</dd>
              <dt>الجلسة الحالية</dt>
              <dd dir="ltr">
                {sub.onlineServerId === null
                  ? "غير متصل"
                  : `${servers.find((s) => s.id === sub.onlineServerId)?.name ?? "—"} · ${sub.ip || "—"}`}
              </dd>
              <dt>الماك</dt>
              <dd dir="ltr">{sub.mac || sub.lastMac || "—"}</dd>
            </dl>
            <button className="secondary-button" onClick={onClose}>
              تم
            </button>
          </>
        ) : (
          <form
            className="edit-form"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {kind === "renew" && (
              <div className="renew-summary" data-testid="renew-summary">
                <div className="renew-point">
                  <span>تاريخ البدء</span>
                  <b dir="ltr">{expiryLabel(renewal.from, settings.timezone)}</b>
                  <small>
                    {renewal.ended
                      ? "الاشتراك منتهٍ، فتبدأ المدة من الآن"
                      : "من نهاية الاشتراك الحالي"}
                  </small>
                </div>
                <div className="renew-added">
                  <CalendarPlus size={18} />
                  <span>مدة الإضافة</span>
                  <b>{durationLabel(renewal.minutes)}</b>
                </div>
                <div className="renew-point renew-end">
                  <span>تاريخ الانتهاء</span>
                  <b dir="ltr">{expiryLabel(renewal.to, settings.timezone)}</b>
                  <small>ينتهي الاشتراك في هذا الوقت بالضبط</small>
                </div>
                <dl className="detail-grid">
                  <dt>الباقة</dt>
                  <dd>{pkg ? `${pkg.name} — ${speedLabel(pkg)}` : "—"}</dd>
                  <dt>الانتهاء الحالي</dt>
                  <dd dir="ltr">{expiryLabel(sub.expiresAt, settings.timezone)}</dd>
                </dl>
              </div>
            )}
            {kind === "expiry" && (
              <ExpiryInput label="تاريخ الانتهاء" value={expiresAt} onChange={setExpiresAt} />
            )}
            {kind === "mac" && (
              <label>
                الماك أدرس (اتركه فارغاً لإلغاء القفل)
                <input
                  dir="ltr"
                  placeholder="AA:BB:CC:DD:EE:FF"
                  value={mac}
                  onChange={(e) => setMac(e.target.value)}
                />
              </label>
            )}
            {kind === "package" && (
              <FormSelect
                label="الباقة الجديدة"
                value={String(packageId)}
                onChange={(v) => setPackageId(Number(v))}
                options={own.map((p) => ({
                  value: String(p.id),
                  label: `${p.name} — ${speedLabel(p)} — ${durationLabel(p.validMinutes)}`,
                }))}
              />
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="button-row form-actions">
              <button className="primary-button" type="submit">
                {kind === "renew" ? "تأكيد التجديد" : "حفظ"}
              </button>
              <button className="secondary-button" type="button" onClick={onClose}>
                إلغاء
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SubscriberForm({ start, onClose }: { start: SubscriberInput; onClose: () => void }) {
  const { managers, servers, packages, session, settings, saveSubscriber } = useDemo();
  const [draft, setDraft] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const isNew = start.id === null;
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const now = isoNow();
  const [trial, setTrial] = useState(false);
  const own = packages.filter((p) => p.managerId === draft.managerId);
  const routers = servers.filter((s) => s.managerId === draft.managerId);
  const set = (patch: Partial<SubscriberInput>) => setDraft((d) => ({ ...d, ...patch }));
  const periodOf = (packageId: number) =>
    packages.find((p) => p.id === packageId)?.validMinutes ?? 43_200;
  const pickPackage = (packageId: number, managerId = draft.managerId) => {
    // A new subscriber's end follows the package; an existing one keeps his own.
    set({
      packageId,
      managerId,
      ...(isNew && !trial
        ? { expiresAt: endFor(managers, managerId, now, periodOf(packageId), settings.timezone) }
        : {}),
    });
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="wide-dialog">
        <DialogTitle>{isNew ? "إضافة مشترك" : `تعديل ${start.username}`}</DialogTitle>
        <DialogDescription>
          يُكتب الحساب في الريديس فور الحفظ ويستطيع المشترك الدخول من راوترات الشبكة.
        </DialogDescription>
        <form
          className="edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            const mac = draft.mac.trim() === "" ? "" : normalizeMac(draft.mac);
            if (draft.mac.trim() !== "" && mac === "") {
              setError("الماك أدرس غير صحيح. مثال: AA:BB:CC:DD:EE:FF");
              return;
            }
            const problem = saveSubscriber({
              ...draft,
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
                  label: `${p.name} — ${speedLabel(p)} — ${timeLabel(p.timeMinutes)} — ${durationLabel(p.validMinutes)}`,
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
              <div className="form-field">
                <span>تاريخ ووقت الانتهاء</span>
                <ExpiryInput
                  label="تاريخ الانتهاء"
                  value={draft.expiresAt}
                  onChange={(expiresAt) => set({ expiresAt })}
                />
              </div>
            </div>
            {isNew && (
              <div className="switch-row">
                <span id="trial-label">
                  تفعيل تجربة مجانية 3 أيام
                  <small>ينتهي الاشتراك بعد ثلاثة أيام من الآن بدل مدة الباقة.</small>
                </span>
                <Switch
                  dir="ltr"
                  aria-labelledby="trial-label"
                  checked={trial}
                  onCheckedChange={(on) => {
                    setTrial(on);
                    set({
                      expiresAt: on
                        ? addMinutes(now, 3 * 1440)
                        : endFor(managers, draft.managerId, now, periodOf(draft.packageId), settings.timezone),
                    });
                  }}
                />
              </div>
            )}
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
      </DialogContent>
    </Dialog>
  );
}
