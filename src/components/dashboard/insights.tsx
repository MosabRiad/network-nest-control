import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import {
  Cable,
  CalendarClock,
  CircleCheck,
  Clock,
  Cpu,
  HardDrive,
  MemoryStick,
  Ticket,
  TicketCheck,
  Timer,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  Users,
  Wifi,
  Zap,
} from "lucide-react";
import { SERVICE_KEYS, serviceInfo } from "./data";
import { useHost } from "./host";
import {
  SUBSCRIBER_STATE_LABEL,
  addDays,
  cardPeriodStats,
  dailyCounts,
  dashboardFigures,
  isoNow,
  isoToday,
  periodDays,
  serviceFigures,
  subscriberState,
  type Package,
  type Period,
  type Subscriber,
} from "./rules";
import { useDemo } from "./store";
import { Badge, CardArtwork, EmptyState, Kpi, Meter } from "./ui";

const n = (value: number) => value.toLocaleString("en-US");

export const PERIODS = ["today", "yesterday", "week", "month", "custom"] as const;
export type PeriodKind = (typeof PERIODS)[number];
const PERIOD_LABEL: Record<PeriodKind, string> = {
  today: "اليوم",
  yesterday: "أمس",
  week: "آخر أسبوع",
  month: "هذا الشهر",
  custom: "مخصص",
};

/** The dashboard's period as it is kept in the page address. */
export type PeriodSearch = { period?: string; from?: string; to?: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Reads the period out of an address; a stranger value falls back to today. */
export function periodSearch(search: Record<string, unknown>): PeriodSearch {
  const text = (key: string) => {
    const value = search[key];
    return typeof value === "string" ? value : undefined;
  };
  const period = text("period");
  const from = text("from");
  const to = text("to");
  return {
    ...(period ? { period } : {}),
    ...(from && DAY.test(from) ? { from } : {}),
    ...(to && DAY.test(to) ? { to } : {}),
  };
}

function chosenPeriod(search: PeriodSearch, today: string): { kind: PeriodKind; days: Period } {
  const kind = PERIODS.find((p) => p === search.period) ?? "today";
  if (kind !== "custom") return { kind, days: periodDays(kind, today) };
  const from = search.from ?? addDays(today, -6);
  const to = search.to ?? today;
  return { kind, days: from <= to ? { from, to } : { from: to, to: from } };
}

/** Card figures with the period buttons: today, yesterday, last week, this month or any range. */
export function CardInsights({
  cards,
  search,
  onSearch,
}: {
  cards: Subscriber[];
  search: PeriodSearch;
  onSearch: (next: PeriodSearch) => void;
}) {
  // The viewer's own day: read after the page is live, the server's clock may be a day apart.
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(-new Date().getTimezoneOffset()), []);
  const today = isoToday(new Date(Date.now() + offset * 60_000));
  const { kind, days } = chosenPeriod(search, today);
  const stats = cardPeriodStats(cards, days, isoNow(), offset);
  return (
    <section className="panel insight-panel">
      <div className="panel-header">
        <div>
          <h2>إحصائيات البطاقات</h2>
          <p>
            الفترة من <span dir="ltr">{days.from}</span> إلى <span dir="ltr">{days.to}</span>
          </p>
        </div>
        <div className="segmented" role="group" aria-label="فترة إحصائيات البطاقات">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={kind === p}
              onClick={() =>
                onSearch(
                  p === "today" ? {} : p === "custom" ? { period: p, from: days.from, to: days.to } : { period: p },
                )
              }
            >
              {PERIOD_LABEL[p]}
            </button>
          ))}
        </div>
      </div>
      {kind === "custom" && (
        <div className="period-range">
          <label>
            من
            <input
              type="date"
              lang="en-GB"
              dir="ltr"
              value={days.from}
              max={days.to}
              onChange={(e) => e.target.value && onSearch({ period: "custom", from: e.target.value, to: days.to })}
            />
          </label>
          <label>
            إلى
            <input
              type="date"
              lang="en-GB"
              dir="ltr"
              value={days.to}
              min={days.from}
              onChange={(e) => e.target.value && onSearch({ period: "custom", from: days.from, to: e.target.value })}
            />
          </label>
        </div>
      )}
      <div className="kpi-grid insight-grid">
        <Kpi label="وُلّدت في الفترة" value={n(stats.generated)} icon={Ticket} tone="blue" />
        <Kpi label="شُبكت في الفترة" value={n(stats.activated)} icon={Zap} tone="violet" />
        <Kpi label="متصلة الآن" value={n(stats.online)} icon={Wifi} tone="green" />
        <Kpi label="فعّالة الآن" value={n(stats.working)} icon={CircleCheck} tone="teal" />
        <Kpi label="منتهية" value={n(stats.expired)} icon={Clock} tone="red" />
        <Kpi label="متاحة للبيع" value={n(stats.available)} icon={TicketCheck} tone="orange" />
      </div>
    </section>
  );
}

const SERVICE_VIEW = {
  pppoe: { title: "متابعة البرودباند والمشتركين", tag: "PPPoE", icon: Cable },
  hotspot: { title: "متابعة الهوتسبوت", tag: "Hotspot", icon: Wifi },
} as const;

/** Permanent accounts by service: broadband first, hotspot under it. */
export function ServiceFollowUp({ list }: { list: Subscriber[] }) {
  const groups = serviceFigures(list, isoNow());
  return (
    <div className="service-stack">
      {groups.map((g) => {
        const view = SERVICE_VIEW[g.service];
        return (
          <section className="panel service-panel" key={g.service} aria-label={view.title}>
            <div className="panel-header">
              <h2>
                <span className="icon-tile teal">
                  <view.icon size={18} />
                </span>
                {view.title}
                <small dir="ltr">{view.tag}</small>
              </h2>
              <div className="button-row">
                <Link to="/subscribers" search={{ tab: "online" }} className="secondary-button">
                  المتصلون الآن
                </Link>
                <Link to="/subscribers" className="secondary-button">
                  قائمة المشتركين
                </Link>
              </div>
            </div>
            <div className="service-figures">
              <div>
                <strong dir="ltr">{n(g.total)}</strong>
                <span>المشتركون</span>
              </div>
              <div className="is-live">
                <strong dir="ltr">{n(g.online)}</strong>
                <span>
                  <i className="live-dot" aria-hidden="true" />
                  المتصلون الآن
                </span>
              </div>
              <div>
                <strong dir="ltr">{n(g.expiringToday)}</strong>
                <span>ينتهي اشتراكهم اليوم</span>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/**
 * Shared home tiles: permanent-account statistics, with all open sessions split into
 * broadband, hotspot and cards in the connected tile.
 */
export function SubscriberTiles({ list, cards }: { list: Subscriber[]; cards: Subscriber[] }) {
  const f = dashboardFigures(list, cards, isoNow());
  const tiles = [
    { key: "total", label: "المشتركون", value: f.total, icon: Users, tone: "blue" },
    { key: "online", label: "المتصلون الآن", value: f.onlineTotal, icon: Wifi, tone: "green" },
    { key: "idle", label: "فعّالون غير متصلين", value: f.activeOffline, icon: UserMinus, tone: "slate" },
    { key: "active", label: "المشتركون الفعّالون", value: f.active, icon: UserCheck, tone: "navy" },
    { key: "expired", label: "المنتهي اشتراكهم", value: f.expired, icon: UserX, tone: "red" },
    { key: "today", label: "ينتهي اشتراكهم اليوم", value: f.expiringToday, icon: Timer, tone: "amber" },
  ] as const;
  return (
    <section className="panel insight-panel" aria-label="ملخص الحسابات والاتصالات">
      <div className="stat-tiles">
        {tiles.map((t, idx) => (
          <div
            className={`stat-tile tile-${t.tone}${t.key === "online" ? " tile-live" : ""}`}
            key={t.key}
            data-testid={`tile-${t.key}`}
            style={{ "--tile-i": idx } as CSSProperties}
          >
            <CardArtwork icon={t.icon} />
            <span className="tile-icon">
              <t.icon size={22} />
            </span>
            <div>
              <span className="tile-label">
                {t.key === "online" && <i className="tile-live-dot" aria-hidden="true" />}
                {t.label}
              </span>
              <strong dir="ltr" key={t.value} className="tile-value">
                {n(t.value)}
              </strong>
              {t.key === "online" && (
                <p className="tile-chips">
                  <b>
                    <Cable size={14} />
                    <span dir="ltr">PPPoE</span> <span dir="ltr">{n(f.onlinePppoe)}</span>
                  </b>
                  <b>
                    <Wifi size={14} />
                    <span dir="ltr">Hotspot</span> <span dir="ltr">{n(f.onlineHotspot)}</span>
                  </b>
                  <b>
                    <Ticket size={14} />
                    <span>كروت</span> <span dir="ltr">{n(f.onlineCards)}</span>
                  </b>
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The VPS as a network's owner sees it: processor, disk and uptime. */
export function HostSummary() {
  const host = useHost(true);
  const meters = [
    { label: "المعالج", icon: Cpu, percent: host.cpuPercent, value: host.cpu, detail: host.cpuDetail, tone: "violet" },
    { label: "القرص", icon: HardDrive, percent: host.diskPercent, value: host.disk, detail: host.diskDetail, tone: "orange" },
  ] as const;
  return (
    <section className="panel insight-panel" aria-label="موارد الخادم">
      <div className="panel-header">
        <div>
          <h2>موارد الخادم</h2>
          <p>خادم المنصة الذي تتصل به راوتراتك</p>
        </div>
      </div>
      <div className="resource-grid">
        {meters.map((m) => (
          <div className={`resource-card kpi-${m.tone}`} key={m.label}>
            <CardArtwork icon={m.icon} />
            <div className="resource-head">
              <span className={`icon-tile ${m.tone}`}>
                <m.icon size={18} />
              </span>
              <span>{m.label}</span>
              <strong dir="ltr">{m.value}</strong>
            </div>
            <Meter value={m.percent} label={m.label} />
            <small dir="auto">{m.detail}</small>
          </div>
        ))}
        <div className="resource-card kpi-green">
          <CardArtwork icon={CalendarClock} />
          <div className="resource-head">
            <span className="icon-tile green">
              <CalendarClock size={18} />
            </span>
            <span>مدة التشغيل</span>
          </div>
          <strong className="resource-uptime">{host.uptime}</strong>
          <small>منذ آخر إعادة تشغيل للخادم</small>
        </div>
      </div>
    </section>
  );
}

/** New accounts of each of the last 14 days, as bars. */
export function NewSubscribersChart({ list }: { list: Subscriber[] }) {
  const days = dailyCounts(list, isoToday());
  const peak = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((sum, d) => sum + d.count, 0);
  return (
    <section className="panel insight-panel">
      <div className="panel-header">
        <div>
          <h2>مشتركون جدد (14 يوم)</h2>
          <p>{total > 0 ? `${n(total)} مشترك أُضيف في آخر 14 يوماً` : "لم يُضف مشترك في آخر 14 يوماً"}</p>
        </div>
      </div>
      <div
        className="bar-chart"
        role="img"
        aria-label={`عدد المشتركين الجدد في كل يوم من آخر 14 يوماً، المجموع ${total}`}
      >
        {days.map((d) => (
          <div className="bar-column" key={d.day} title={`${d.day}: ${d.count}`}>
            <b>{d.count > 0 ? d.count : ""}</b>
            <i style={{ height: `${(d.count / peak) * 100}%` }} className={d.count ? "" : "is-empty"} />
            <small dir="ltr">{d.day.slice(8)}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The newest accounts added by hand. */
export function LatestSubscribers({
  list,
  packages,
}: {
  list: Subscriber[];
  packages: Package[];
}) {
  const now = isoNow();
  const rows = [...list]
    .filter((s) => s.batchId === null)
    .sort((a, b) => (a.createdAt === b.createdAt ? b.id - a.id : a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 6);
  return (
    <section className="panel insight-panel">
      <div className="panel-header">
        <div>
          <h2>أحدث المشتركين</h2>
          <p>آخر من أُضيف إلى الشبكة</p>
        </div>
        <Link to="/subscribers" className="text-link">
          كل المشتركين
        </Link>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={UserPlus} title="لا يوجد مشتركون بعد" text="أول مشترك تضيفه يظهر هنا.">
          <Link to="/subscribers" className="primary-button">
            <UserPlus size={17} />
            إضافة مشترك
          </Link>
        </EmptyState>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>المشترك</th>
                <th>الباقة</th>
                <th>أُضيف في</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const state = subscriberState(s, now);
                return (
                  <tr key={s.id}>
                    <td>
                      <div className="owner-cell">
                        <strong>{`${s.firstName} ${s.lastName}`.trim()}</strong>
                        <small dir="ltr">{s.username}</small>
                      </div>
                    </td>
                    <td>{packages.find((p) => p.id === s.packageId)?.name ?? "—"}</td>
                    <td className="date-cell" dir="ltr">
                      {s.createdAt}
                    </td>
                    <td>
                      <Badge
                        tone={
                          state === "online"
                            ? "success"
                            : state === "offline"
                              ? "neutral"
                              : state === "expired"
                                ? "danger"
                                : "warning"
                        }
                      >
                        {SUBSCRIBER_STATE_LABEL[state]}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** The VPS itself: processor, memory, disk and uptime, and whether each service runs. */
export function HostResources() {
  const host = useHost(true);
  const { services, session } = useDemo();
  const states = host.services ?? services;
  const meters = [
    { label: "المعالج", icon: Cpu, percent: host.cpuPercent, value: host.cpu, detail: host.cpuDetail, tone: "violet" },
    { label: "الذاكرة (RAM)", icon: MemoryStick, percent: host.ramPercent, value: host.ram, detail: host.ramDetail, tone: "blue" },
    { label: "القرص", icon: HardDrive, percent: host.diskPercent, value: host.disk, detail: host.diskDetail, tone: "orange" },
  ] as const;
  return (
    <section className="panel insight-panel">
      <div className="panel-header">
        <div>
          <h2>موارد الخادم</h2>
          <p>
            {session.live ? "قراءة مباشرة من الخادم، تتحدث كل 15 ثانية" : "المعالج والذاكرة والقرص"} · مدة
            التشغيل {host.uptime}
          </p>
        </div>
        <Link to="/monitor" className="text-link">
          المراقبة والخدمات
        </Link>
      </div>
      <div className="resource-grid">
        {meters.map((m) => (
          <div className={`resource-card kpi-${m.tone}`} key={m.label}>
            <CardArtwork icon={m.icon} />
            <div className="resource-head">
              <span className={`icon-tile ${m.tone}`}>
                <m.icon size={18} />
              </span>
              <span>{m.label}</span>
              <strong dir="ltr">{m.value}</strong>
            </div>
            <Meter value={m.percent} label={m.label} />
            <small dir="auto">{m.detail}</small>
          </div>
        ))}
        <div className="resource-card kpi-green">
          <CardArtwork icon={CalendarClock} />
          <div className="resource-head">
            <span className="icon-tile green">
              <CalendarClock size={18} />
            </span>
            <span>مدة التشغيل</span>
          </div>
          <strong className="resource-uptime">{host.uptime}</strong>
          <small>منذ آخر إعادة تشغيل للخادم</small>
        </div>
      </div>
      <ul className="service-strip" aria-label="حالة خدمات الخادم">
        {SERVICE_KEYS.map((key) => (
          <li key={key}>
            <Badge tone={!host.ready ? "neutral" : states[key] ? "success" : "danger"}>
              {serviceInfo[key].name}
            </Badge>
            <small>{!host.ready ? "جارٍ الفحص" : states[key] ? "يعمل" : "متوقف"}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
