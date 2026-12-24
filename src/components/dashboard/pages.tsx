import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { Gauge, Server, ShieldCheck, Ticket, UserCog, Users } from "lucide-react";
import { CardInsights, LatestSubscribers, NewSubscribersChart } from "./insights";
import { isoToday, managerSummary, permanentSubscribers } from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { SubscriberKpis } from "./subscribers";
import { EmptyState, FormSelect, Meter, RadiusBadge, RouterRefresh, ServerCard } from "./ui";

const n = (value: number) => value.toLocaleString("en-US");
/** On a network's own address the page is fixed to that network. */
export function CustomerPage() {
  const { managers, plans, servers, subscribers, cards, packages, session } = useDemo();
  const search = useSearch({ from: "/customers" });
  const navigate = useNavigate({ from: "/customers" });
  const networkLabel = session.user?.role === "manager" ? session.user.subdomain : session.label;
  const [picked, setPicked] = useState(String(managers[0]?.id ?? ""));
  const manager = networkLabel
    ? managers.find((m) => m.subdomain === networkLabel)
    : (managers.find((m) => String(m.id) === picked) ?? managers[0]);
  if (!manager) {
    return (
      <DashboardShell title="لوحة صاحب الشبكة">
        <section className="panel">
          <EmptyState
            icon={UserCog}
            title="لا يوجد مدراء بعد"
            text="أضف أول مدير شبكة من صفحة المدراء لتظهر لوحة شبكته هنا."
          >
            <Link to="/managers" className="primary-button">
              المدراء
            </Link>
          </EmptyState>
        </section>
      </DashboardShell>
    );
  }
  const {
    plan,
    servers: own,
    active,
    status,
  } = managerSummary(manager, plans, servers, subscribers, isoToday());
  const max = plan?.maxActiveSubscribers ?? 0;
  return (
    <DashboardShell title="لوحة صاحب الشبكة">
      <PageHeading
        title={`لوحة ${manager.network}`}
        description={
          networkLabel
            ? "بيانات شبكتك وسيرفراتك فقط."
            : "ما يراه صاحب الشبكة: بيانات شبكته وسيرفراته فقط."
        }
      >
        {!networkLabel && (
          <Link to="/dashboard" className="secondary-button">
            <ShieldCheck size={17} />
            العودة إلى الإدارة
          </Link>
        )}
      </PageHeading>
      {!networkLabel && (
        <div style={{ maxWidth: 320, marginBottom: 22 }}>
          <FormSelect
            label="اختر الشبكة"
            value={String(manager.id)}
            onChange={setPicked}
            options={managers.map((m) => ({
              value: String(m.id),
              label: `${m.network} — ${m.name}`,
            }))}
          />
        </div>
      )}
      <div className="status-box">
        <RadiusBadge status={status} />
        <div>
          <strong>
            خطة {plan?.name ?? "—"} · ينتهي الاشتراك <span dir="ltr">{manager.expiresAt}</span>
          </strong>
          <p>{status.reason}</p>
          {max > 0 && (
            <div className="meter-line" style={{ maxWidth: 360 }}>
              <Meter value={(active / max) * 100} label="استخدام حد المشتركين" />
              <b dir="ltr" style={{ width: "auto" }}>
                {n(active)} / {n(max)}
              </b>
            </div>
          )}
        </div>
      </div>
      <SubscriberKpis list={permanentSubscribers(subscribers).filter((s) => s.managerId === manager.id)} />
      <RouterRefresh />
      <Link
        to="/subscribers"
        search={{ tab: "online" }}
        className="secondary-button"
        style={{ marginBottom: 18 }}
      >
        المشتركون المتصلون الآن
      </Link>
      {networkLabel && (
        <div className="button-row" style={{ marginBottom: 22 }}>
          <Link to="/subscribers" className="primary-button">
            <Users size={17} />
            إدارة المشتركين
          </Link>
          <Link to="/cards" className="secondary-button">
            <Ticket size={17} />
            الكروت
          </Link>
          <Link to="/packages" className="secondary-button">
            <Gauge size={17} />
            الباقات
          </Link>
        </div>
      )}
      <CardInsights
        cards={cards.filter((c) => c.managerId === manager.id)}
        search={search}
        onSearch={(next) => void navigate({ to: ".", search: next, replace: true, resetScroll: false })}
      />
      <div className="insight-columns">
        <NewSubscribersChart list={permanentSubscribers(subscribers).filter((s) => s.managerId === manager.id)} />
        <LatestSubscribers
          list={permanentSubscribers(subscribers).filter((s) => s.managerId === manager.id)}
          packages={packages}
        />
      </div>
      <h2 className="section-title">السيرفرات — كل سيرفر ببياناته</h2>
      <div className="server-grid">
        {own.map((s) => (
          <ServerCard key={s.id} server={s} />
        ))}
      </div>
      {own.length === 0 && (
        <section className="panel">
          <EmptyState
            icon={Server}
            title="لا يوجد سيرفر لهذه الشبكة بعد"
            text="تضيف إدارة المنصة راوتر الشبكة، ثم تظهر هنا قراءاته ومشتركوه."
          />
        </section>
      )}
    </DashboardShell>
  );
}

export function ReportsPage() {
  const { managers, plans, servers, subscribers } = useDemo();
  const today = isoToday();
  const peak = Math.max(1, ...servers.map((s) => s.online));
  return (
    <DashboardShell title="التقارير">
      <PageHeading title="التقارير" description="استخدام حدود الخطط والمتصلون على كل سيرفر." />
      <section className="panel" style={{ padding: 21 }}>
        <h2>استخدام حد المشتركين لكل شبكة</h2>
        {managers.map((m) => {
          const { plan, active } = managerSummary(m, plans, servers, subscribers, today);
          const max = plan?.maxActiveSubscribers ?? 0;
          return (
            <div className="meter-line" key={m.id}>
              <span style={{ width: 110 }}>{m.network}</span>
              <Meter value={max > 0 ? (active / max) * 100 : 0} label={`حد ${m.network}`} />
              <b dir="ltr" style={{ width: 90 }}>
                {n(active)} / {max > 0 ? n(max) : "∞"}
              </b>
            </div>
          );
        })}
      </section>
      <section className="panel" style={{ padding: 21, marginTop: 22 }}>
        <h2>المتصلون الآن على كل سيرفر</h2>
        {servers.map((s) => (
          <div className="meter-line" key={s.id}>
            <span style={{ width: 110 }} dir="ltr">
              {s.name}
            </span>
            <Meter value={(s.online / peak) * 100} label={`متصلو ${s.name}`} />
            <b dir="ltr" style={{ width: 90 }}>
              {n(s.online)}
            </b>
          </div>
        ))}
      </section>
    </DashboardShell>
  );
}
