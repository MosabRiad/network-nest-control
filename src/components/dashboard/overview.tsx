import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowUpLeft,
  Server,
  Ticket,
  TriangleAlert,
  UserCheck,
  UserCog,
  Users,
  Wifi,
} from "lucide-react";
import {
  CardInsights,
  HostResources,
  LatestSubscribers,
  NewSubscribersChart,
  ServiceFollowUp,
} from "./insights";
import { daysLeft, isoNow, isoToday, managerSummary, subscriberStats, permanentSubscribers, liveSessionCount } from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import {
  Badge,
  EmptyState,
  Kpi,
  LossValue,
  PingValue,
  RadiusBadge,
  RouterRefresh,
  TunnelBadge,
} from "./ui";

const n = (value: number) => value.toLocaleString("en-US");

export function Overview() {
  const { managers, plans, servers, subscribers, cards, packages } = useDemo();
  const search = useSearch({ from: "/dashboard" });
  const navigate = useNavigate({ from: "/dashboard" });
  const today = isoToday();
  const summaries = managers.map((m) => ({
    manager: m,
    ...managerSummary(m, plans, servers, subscribers, today),
  }));
  const permanent = permanentSubscribers(subscribers);
  const stats = subscriberStats(permanent, isoNow());
  // What needs the administration's eye now: accounts about to end or stopped, routers that are down.
  const alerts = [
    ...summaries.flatMap(({ manager, status }) => {
      const left = daysLeft(manager.expiresAt, today);
      if (status.state !== "running") return [{ key: `m${manager.id}`, title: manager.network, text: status.reason }];
      if (left <= 7) {
        return [{ key: `m${manager.id}`, title: manager.network, text: `ينتهي اشتراك ${manager.name} خلال ${left} يوم.` }];
      }
      return [];
    }),
    ...servers
      .filter((s) => s.ping === null || s.state === "موقوف")
      .map((s) => ({
        key: `s${s.id}`,
        title: s.name,
        text: s.state === "موقوف" ? "السيرفر موقوف من الإدارة." : "الراوتر لا يردّ عبر النفق.",
      })),
  ];
  const connected = servers.filter((s) => s.ping !== null && s.state !== "موقوف").length;
  const attention = summaries.filter((s) => s.status.state !== "running").length;
  return (
    <DashboardShell>
      <PageHeading title="الرئيسية" description="حالة المدراء والسيرفرات والمشتركين في لمحة واحدة.">
        <Link to="/managers" className="secondary-button">
          <UserCog size={17} />
          إضافة مدير
        </Link>
        <Link to="/servers" className="secondary-button">
          <Server size={17} />
          إضافة سيرفر
        </Link>
        <Link to="/cards" className="primary-button">
          <Ticket size={17} />
          توليد كروت
        </Link>
      </PageHeading>
      <RouterRefresh />
      <div className="kpi-grid">
        <Kpi
          label="المدراء"
          value={n(managers.length)}
          icon={UserCog}
          hint={`${attention} يحتاج متابعة`}
        />
        <Kpi
          label="السيرفرات المتصلة"
          value={`${connected} / ${servers.length}`}
          icon={Server}
          tone="blue"
        />
        <Kpi label="المشتركون" value={n(stats.total)} icon={Users} tone="violet" />
        <Kpi label="المشتركون النشطون" value={n(stats.active)} icon={UserCheck} tone="orange" />
        <Kpi label="المتصلون الآن" value={n(liveSessionCount([...permanent, ...cards]))} icon={Wifi} tone="pink" />
        <Kpi label="الكروت" value={n(cards.length)} icon={Ticket} />
      </div>
      <ServiceFollowUp list={permanent} />
      <HostResources />
      {alerts.length > 0 && (
        <section className="panel insight-panel" aria-label="تنبيهات">
          <div className="panel-header">
            <div>
              <h2>تحتاج متابعة</h2>
              <p>{alerts.length} تنبيه على الشبكات والسيرفرات</p>
            </div>
          </div>
          <ul className="alert-list">
            {alerts.map((a) => (
              <li key={a.key}>
                <TriangleAlert size={16} />
                <strong dir="auto">{a.title}</strong>
                <span>{a.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <CardInsights
        cards={cards}
        search={search}
        onSearch={(next) => void navigate({ to: ".", search: next, replace: true, resetScroll: false })}
      />
      <div className="insight-columns">
        <NewSubscribersChart list={permanent} />
        <LatestSubscribers list={permanent} packages={packages} />
      </div>
      <section className="panel" style={{ marginTop: 22 }}>
        <div className="panel-header">
          <div>
            <h2>ريديس كل شبكة</h2>
            <p>كل شبكة تُحسب لوحدها، ولا تتأثر بغيرها</p>
          </div>
          <Link to="/managers" className="text-link">
            كل المدراء
            <ArrowLeft size={15} />
          </Link>
        </div>
        <div className="table-scroll" style={{ marginTop: 16 }}>
          <table>
            <thead>
              <tr>
                <th>الشبكة</th>
                <th>المدير</th>
                <th>السيرفرات</th>
                <th>النشطون / الحد</th>
                <th>ينتهي في</th>
                <th>حالة الريديس</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map(({ manager, plan, servers: own, active, status }) => (
                <tr key={manager.id}>
                  <td>
                    <Link
                      to="/managers/$managerId"
                      params={{ managerId: String(manager.id) }}
                      className="text-link"
                    >
                      {manager.network}
                    </Link>
                  </td>
                  <td>{manager.name}</td>
                  <td>{own.length}</td>
                  <td dir="ltr">
                    {n(active)} /{" "}
                    {plan && plan.maxActiveSubscribers > 0 ? n(plan.maxActiveSubscribers) : "∞"}
                  </td>
                  <td className="date-cell" dir="ltr">
                    {manager.expiresAt}
                  </td>
                  <td>
                    <RadiusBadge status={status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {managers.length === 0 && (
            <EmptyState
              icon={UserCog}
              title="لا توجد شبكات بعد"
              text="ابدأ بإضافة أول مدير شبكة، ثم أضف له سيرفراً وباقات."
            >
              <Link to="/managers" className="primary-button">
                <UserCog size={17} />
                إضافة مدير
              </Link>
            </EmptyState>
          )}
        </div>
      </section>
      <section className="panel" style={{ marginTop: 22 }}>
        <div className="panel-header">
          <div>
            <h2>السيرفرات</h2>
            <p>حالة الاتصال بكل راوتر MikroTik</p>
          </div>
          <Link to="/monitor" className="text-link">
            المراقبة والخدمات
            <ArrowUpLeft size={15} />
          </Link>
        </div>
        <div className="table-scroll" style={{ marginTop: 16 }}>
          <table>
            <thead>
              <tr>
                <th>اسم السيرفر</th>
                <th>تابع لـ</th>
                <th>الأونلاين</th>
                <th>اتصال النفق</th>
                <th>ping</th>
                <th>packet loss</th>
              </tr>
            </thead>
            <tbody>
              {servers.map((s) => (
                <tr key={s.id}>
                  <td dir="ltr">{s.name}</td>
                  <td>{managers.find((m) => m.id === s.managerId)?.name ?? "—"}</td>
                  <td>{n(s.online)}</td>
                  <td>
                    <TunnelBadge server={s} />
                  </td>
                  <td>
                    <PingValue ping={s.ping} />
                  </td>
                  <td>
                    <LossValue loss={s.loss} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {servers.length === 0 && (
            <EmptyState
              icon={Server}
              title="لا توجد سيرفرات بعد"
              text="كل راوتر MikroTik تضيفه يظهر هنا بحالة اتصاله."
            />
          )}
        </div>
      </section>
    </DashboardShell>
  );
}
