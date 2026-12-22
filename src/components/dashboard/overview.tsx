import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpLeft, Cpu, Server, UserCheck, UserCog, Users, Wifi } from "lucide-react";
import { useHost } from "./host";
import { isoToday, managerSummary, subscriberStats } from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { Badge, EmptyState, Kpi, LossValue, PingValue, RadiusBadge } from "./ui";

const n = (value: number) => value.toLocaleString("en-US");

export function Overview() {
  const { managers, plans, servers, subscribers } = useDemo();
  const host = useHost();
  const today = isoToday();
  const summaries = managers.map((m) => ({
    manager: m,
    ...managerSummary(m, plans, servers, subscribers, today),
  }));
  const stats = subscriberStats(subscribers, today);
  const connected = servers.filter((s) => s.apiConnected).length;
  const attention = summaries.filter((s) => s.status.state !== "running").length;
  return (
    <DashboardShell>
      <PageHeading title="الرئيسية" description="حالة المدراء والسيرفرات والمشتركين في لمحة واحدة.">
        <Link to="/servers" className="primary-button">
          <Server size={17} />
          السيرفرات
        </Link>
      </PageHeading>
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
        <Kpi
          label="المشتركون النشطون"
          value={n(stats.active)}
          icon={UserCheck}
          tone="orange"
        />
        <Kpi label="المتصلون الآن" value={n(stats.online)} icon={Wifi} tone="pink" />
        <Kpi label="معالج الخادم" value={host.cpu} icon={Cpu} />
      </div>
      <section className="panel">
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
                <th>Api Status</th>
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
                    <Badge tone={s.apiConnected ? "success" : "danger"}>
                      {s.apiConnected ? "متصل" : "غير متصل"}
                    </Badge>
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
