import { useMemo, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  Ban,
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
  UserCheck,
  UserPlus,
  UserX,
  Users,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { PressMenu } from "./press-menu";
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
import { Pager, TableTools, usePaged } from "./table-tools";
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
  type TabDot,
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
  all: "الكل",
  online: "المتصلون الآن",
  active: "المفعّلون",
  suspended: "الموقوفون",
  expired: "المنتهية",
};

const tabIcon: Record<SubscriberTab, LucideIcon> = {
  all: Users,
  online: Wifi,
  active: UserCheck,
  suspended: Ban,
  expired: UserX,
};

const tabDot: Partial<Record<SubscriberTab, TabDot>> = {
  online: "success",
  active: "info",
  suspended: "warning",
  expired: "danger",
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

const download = (name: string, text: string) => saveFile(name, new Blob([text], { type: "text/csv;charset=utf-8" }));

/** The fields of an account the form edits; readings of the router stay out. */
export function asInput(s: Subscriber): SubscriberInput {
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
  const [removing, setRemoving] = useState<number[] | null>(null);
  const [kicked, setKicked] = useState<{ ok: boolean; text: string } | null>(null);
  const day = isoToday();
  // States are judged to the minute: an account that ended an hour ago is already expired.
  const today = isoNow();
  const kick = (ids: number[]) =>
    confirmAction(
      "فصل الجلسات المحددة",
      "سيتم فصل جميع الجلسات المفتوحة للحسابات المحددة. يمكنها العودة إذا لم تكن موقوفة.",
      async () => {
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
      },
    );

  const scope = own?.id ?? (network === "all" ? undefined : Number(network));
  // Cards have their own pages; this one is for the permanent Hotspot and PPPoE accounts.
  const scoped = subscribers.filter((s) => s.batchId === null && (scope === undefined || s.managerId === scope));
  const word = q.trim().toLowerCase();
  const tabCounts = useMemo<Record<SubscriberTab, number>>(() => {
    let active = 0;
    let suspended = 0;
    let expired = 0;
    for (const s of scoped) {
      const st = subscriberState(s, today);
      if (st === "online" || st === "offline") active += 1;
      else if (st === "suspended") suspended += 1;
      else if (st === "expired") expired += 1;
    }
    return {
      all: scoped.length,
      online: onlineSessionRows(scoped).length,
      active,
      suspended,
      expired,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribers, scope, today]);
  // The list is filtered once per change of the records or the filters, then drawn a page at a time.
  const rows = useMemo(
    () =>
      (tab === "online" ? onlineSessionRows(scoped) : scoped).filter(
        (s) =>
          (tab === "online" || inTab(tab, subscriberState(s, today))) &&
          `${s.firstName} ${s.lastName} ${s.username} ${s.mobile}`.toLowerCase().includes(word) &&
          macMatches(s.mac || s.lastMac || "", mac, macMode),
      ),
    // `today` moves every minute; `scoped` follows the records.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [subscribers, scope, tab, word, mac, macMode, today],
  );
  const paged = usePaged(rows, `${tab}|${word}|${mac}|${macMode}|${scope ?? "all"}`);
  const shownIds = useMemo(() => new Set(rows.map((s) => s.id)), [rows]);
  const chosen = picked.filter((id) => shownIds.has(id));
  const packageById = useMemo(() => new Map(packages.map((p) => [p.id, p])), [packages]);
  const packageOf = (id: number) => packageById.get(id);
  const serverName = (id: number | null) =>
    id === null ? "أي سيرفر" : (servers.find((s) => s.id === id)?.name ?? "—");
  const networkOf = (id: number) => managers.find((m) => m.id === id)?.network ?? "—";

  const newSearch = !ownerView && scope !== undefined ? { network: scope } : {};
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
            ? "أرقام حسابات Hotspot و PPPoE البطاقات اليومية لها قسمها الخاص."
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
        {managers.length > 0 && (
          <Link to="/subscriber" search={newSearch} className="primary-button">
            <UserPlus size={17} />
            إضافة مشترك
          </Link>
        )}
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
            className="panel-tabs pill-tabs subscriber-tabs"
            label="تصفية المشتركين"
            value={tab}
            onChange={(t) => {
              setPicked([]);
              void navigate({ to: ".", search: t === "all" ? {} : { tab: t }, replace: true });
            }}
            items={SUBSCRIBER_TABS.map((t) => {
              const dot = tabDot[t];
              return {
                value: t,
                label: tabLabel[t],
                icon: tabIcon[t],
                count: tabCounts[t],
                ...(dot ? { dot } : {}),
              };
            })}
          />
          <div className="table-toolbar subscriber-toolbar">
            <SearchField value={q} onChange={setQ} placeholder="ابحث بالاسم أو اسم المستخدم أو الموبايل" />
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
          </div>
          {chosen.length > 0 && (
            <div className="bulk-bar" role="group" aria-label="إجراءات على المحددين">
              <strong>تم تحديد {n(chosen.length)}</strong>
              <button
                className="secondary-button small-button"
                onClick={() =>
                  confirmAction(
                    "إيقاف الحسابات المحددة",
                    "سيُمنع دخول الحسابات المحددة وتُفصل جلساتها المفتوحة.",
                    () => {
                      store.patchSubscribers(chosen, { suspended: true });
                      setPicked([]);
                    },
                  )
                }
              >
                إيقاف المحددين
              </button>
              <button
                className="secondary-button small-button"
                onClick={() =>
                  confirmAction(
                    "تفعيل الحسابات المحددة",
                    "ستتمكن الحسابات المحددة من الدخول ضمن وقتها وصلاحيتها.",
                    () => {
                      store.patchSubscribers(chosen, { suspended: false });
                      setPicked([]);
                    },
                  )
                }
              >
                تفعيل المحددين
              </button>
              <button
                disabled={!store.can("disconnect")}
                className="secondary-button small-button"
                onClick={() => void kick(chosen)}
              >
                <PlugZap size={14} />
                فصل المحددين
              </button>
              <button
                disabled={!store.can("deleteAccounts")}
                className="danger-button small-button"
                onClick={() => setRemoving(chosen)}
              >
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
          <TableTools name="subscribers">
            <button className="tool-button subscriber-export" onClick={exportRows} disabled={rows.length === 0}>
              <FileSpreadsheet size={16} />
              تصدير Excel
            </button>
          </TableTools>
          <div className="table-scroll subscriber-table">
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
                {paged.rows.map((s) => {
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
                            setPicked(on === true ? [...chosen, s.id] : chosen.filter((id) => id !== s.id))
                          }
                        />
                      </td>
                      <td>
                        <PressMenu
                          className={`action-trigger action-${state}`}
                          ariaLabel={`إجراءات ${s.username}`}
                          label={
                            <>
                              إجراءات
                              <ChevronDown size={15} />
                            </>
                          }
                        >
                            <DropdownMenuItem disabled={!pkg} onSelect={() => setQuick({ kind: "renew", id: s.id })}>
                              <RefreshCw size={16} />
                              تجديد الباقة
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setQuick({ kind: "expiry", id: s.id })}>
                              <CalendarPlus size={16} />
                              تعديل الانتهاء
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() =>
                                confirmAction(
                                  s.suspended ? "تشغيل الحساب" : "إيقاف الحساب",
                                  `الحساب ${s.username} — ${s.suspended ? "السماح بالدخول مجدداً" : "منع الدخول وفصل الجلسات المفتوحة"}.`,
                                  () => store.patchSubscribers([s.id], { suspended: !s.suspended }),
                                )
                              }
                            >
                              {s.suspended ? <LockOpen size={16} /> : <Lock size={16} />}
                              {s.suspended ? "تشغيل الحساب" : "إيقاف التشغيل"}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => void navigate({ to: "/subscriber", search: { id: s.id } })}
                            >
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
                        </PressMenu>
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
                          <small className="remaining-value">المتبقي {leftLabel(accountLeft(s, pkg, today))}</small>
                        </div>
                      </td>
                      <td className="date-cell" dir="ltr">
                        {s.firstUse && !s.startedAt ? "تبدأ من أول دخول" : expiryLabel(s.expiresAt, settings.timezone)}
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
                  text="أضف مشتركاً على Hotspot أو PPPoE واختر باقته، فيُكتب حسابه في RADIUS ويدخل من راوترات الشبكة."
                >
                  {managers.length > 0 && (
                    <Link to="/subscriber" search={newSearch} className="primary-button">
                      <UserPlus size={17} />
                      إضافة مشترك
                    </Link>
                  )}
                </EmptyState>
              ))}
          </div>
          <Pager page={paged.page} pages={paged.pages} total={paged.total} onPage={paged.setPage} />
        </section>
      )}
      {quick && quickSub && (
        <QuickEdit key={`${quick.kind}-${quick.id}`} kind={quick.kind} sub={quickSub} onClose={() => setQuick(null)} />
      )}
      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>حذف {removing?.length === 1 ? "المشترك" : `${n(removing?.length ?? 0)} مشترك`}</DialogTitle>
          <DialogDescription>
            يُحذف الحساب من اللوحة ومن RADIUS ولا يستطيع الدخول بعدها. لا يمكن التراجع.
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
function QuickEdit({ kind, sub, onClose }: { kind: QuickKind; sub: Subscriber; onClose: () => void }) {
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
  const firstLogin = sub.startedAt ?? sub.firstUsedAt ?? (sub.onlineServerId !== null ? sub.lastLoginAt : null);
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
              <dd>{pkg ? pkg.name : "—"}</dd>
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
              <dd dir="ltr">{firstLogin ? momentLabel(firstLogin, settings.timezone) : "لم يدخل بعد"}</dd>
              <dt>آخر دخول</dt>
              <dd dir="ltr">{sub.lastLoginAt ? momentLabel(sub.lastLoginAt, settings.timezone) : "—"}</dd>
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
                  <small>{renewal.ended ? "الاشتراك منتهٍ، فتبدأ المدة من الآن" : "من نهاية الاشتراك الحالي"}</small>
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
                  <dd>{pkg ? pkg.name : "—"}</dd>
                  <dt>الانتهاء الحالي</dt>
                  <dd dir="ltr">{expiryLabel(sub.expiresAt, settings.timezone)}</dd>
                </dl>
              </div>
            )}
            {kind === "expiry" && <ExpiryInput label="تاريخ الانتهاء" value={expiresAt} onChange={setExpiresAt} />}
            {kind === "mac" && (
              <label>
                الماك أدرس (اتركه فارغاً لإلغاء القفل)
                <input dir="ltr" placeholder="AA:BB:CC:DD:EE:FF" value={mac} onChange={(e) => setMac(e.target.value)} />
              </label>
            )}
            {kind === "package" && (
              <FormSelect
                label="الباقة الجديدة"
                value={String(packageId)}
                onChange={(v) => setPackageId(Number(v))}
                options={own.map((p) => ({
                  value: String(p.id),
                  label: p.name,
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
