import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { BellRing, Gauge, RadioTower, Server, ShieldCheck, Ticket, UserCog, Users } from "lucide-react";
import { CardInsights, HostSummary, LatestSubscribers, SubscriberTiles } from "./insights";
import {
  daysLeft,
  dashboardFigures,
  isoNow,
  isoToday,
  licenseNotice,
  managerSummary,
  permanentSubscribers,
} from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { EmptyState, FormSelect, Meter, PingValue, RadiusBadge, ServerCard } from "./ui";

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
  const today = isoToday();
  const notice = licenseNotice(daysLeft(manager.expiresAt, today));
  const ownSubscribers = permanentSubscribers(subscribers).filter((s) => s.managerId === manager.id);
  const ownCards = cards.filter((c) => c.managerId === manager.id);
  const now = dashboardFigures(ownSubscribers, ownCards, isoNow());
  return (
    <DashboardShell title="لوحة التحكم">
      <PageHeading
        title={`لوحة ${manager.network}`}
        description={
          networkLabel
            ? "بيانات شبكتك وسيرفراتك فقط."
            : "ما يراه صاحب الشبكة: بيانات شبكته وسيرفراته فقط."
        }
      >
        {networkLabel ? (
          <>
            <Link to="/packages" className="secondary-button">
              <Gauge size={17} />
              الباقات
            </Link>
            <Link to="/cards" className="secondary-button">
              <Ticket size={17} />
              الكروت
            </Link>
            <Link to="/subscribers" className="primary-button">
              <Users size={17} />
              إدارة المشتركين
            </Link>
          </>
        ) : (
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
      <section className="network-strip" aria-label="حالة الشبكة">
        <span className="signal-mark" aria-hidden="true">
          <RadioTower size={21} />
        </span>
        <div>
          <strong>
            {manager.network} · ينتهي الاشتراك <span dir="ltr">{manager.expiresAt}</span>
          </strong>
          <p>{status.reason}</p>
          <div className="strip-live" data-testid="strip-live">
            <span className="strip-total">
              <i className="live-dot" aria-hidden="true" />
              المتصلون الآن <b dir="ltr">{n(now.onlineTotal)}</b>
            </span>
            <span className="strip-chip">
              مشتركون دائمون <b dir="ltr">{n(now.onlineSubscribers)}</b>
            </span>
            <span className="strip-chip">
              كروت <b dir="ltr">{n(now.onlineCards)}</b>
            </span>
            {max > 0 && (
              <span className="strip-chip">
                حد الخطة <b dir="ltr">{n(max)}</b>
              </span>
            )}
            {own.map((s) => (
              <span className="strip-chip strip-ping" key={s.id}>
                Ping <span dir="auto">{s.name}</span> <PingValue ping={s.ping} />
              </span>
            ))}
          </div>
          {max > 0 && (
            <div className="meter-line">
              <Meter value={(active / max) * 100} label="الحسابات المتصلة الآن من حد الخطة" />
              <b dir="ltr" style={{ width: "auto" }}>
                {n(active)} / {n(max)}
              </b>
            </div>
          )}
        </div>
        <RadiusBadge status={status} />
        <i className="strip-scan" aria-hidden="true" />
      </section>
      {notice && (
        <p className="license-notice" role="status">
          <BellRing size={18} />
          {notice}
        </p>
      )}
      <SubscriberTiles list={ownSubscribers} cards={ownCards} />
      <CardInsights
        cards={ownCards}
        search={search}
        onSearch={(next) => void navigate({ to: ".", search: next, replace: true, resetScroll: false })}
      />
      <HostSummary />
      <div className="dash-columns">
        <LatestSubscribers list={ownSubscribers} packages={packages} />
        <div className="dash-servers">
          {own.map((s) => (
            <ServerCard key={s.id} server={s} />
          ))}
          {own.length === 0 && (
            <section className="panel">
              <EmptyState
                icon={Server}
                title="لا يوجد سيرفر لهذه الشبكة بعد"
                text="تضيف إدارة المنصة راوتر الشبكة، ثم تظهر هنا قراءاته ومشتركوه."
              />
            </section>
          )}
        </div>
      </div>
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
