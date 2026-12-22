import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Server, ShieldCheck, UserCheck, Users, Wifi } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Subscriber } from "./data";
import { isoToday, managerSummary } from "./rules";
import { DashboardShell, PageHeading, SearchField } from "./shell";
import { useDemo } from "./store";
import { Badge, FormSelect, Kpi, Meter, RadiusBadge, ServerCard, type Tone } from "./ui";

const n = (value: number) => value.toLocaleString("en-US");
const subscriberTone: Record<Subscriber["status"], Tone> = {
  متصل: "success",
  "غير متصل": "warning",
  منتهي: "danger",
};

/** Lists subscribers of one manager only, or of the manager picked in the filter. */
export function SubscriberTable({ managerId }: { managerId?: number }) {
  const { servers, managers, subscribers } = useDemo();
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("all");
  const [detail, setDetail] = useState<Subscriber | null>(null);
  const serverOf = (id: number) => servers.find((s) => s.id === id);
  const scope = managerId ?? (owner === "all" ? undefined : Number(owner));
  const visible = subscribers.filter((s) => {
    const server = serverOf(s.serverId);
    return server && (scope === undefined || server.managerId === scope);
  });
  const filtered = visible.filter((s) =>
    `${s.name} ${s.username}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <section className="panel">
      <div className="table-toolbar">
        <SearchField value={q} onChange={setQ} placeholder="ابحث عن مشترك أو اسم المستخدم..." />
        {managerId === undefined && (
          <div style={{ width: 170 }}>
            <FormSelect
              label="تصفية حسب الشبكة"
              value={owner}
              onChange={setOwner}
              options={[
                { value: "all", label: "كل الشبكات" },
                ...managers.map((m) => ({ value: String(m.id), label: m.network })),
              ]}
            />
          </div>
        )}
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>المشترك</th>
              <th>السيرفر</th>
              <th>عنوان IP</th>
              <th>السرعة</th>
              <th>الحالة</th>
              <th>الاستهلاك</th>
              <th>انتهاء الاشتراك</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr key={s.username}>
                <td>
                  <div className="owner-cell">
                    <strong>{s.name}</strong>
                    <small>{s.username}</small>
                  </div>
                </td>
                <td dir="ltr">{serverOf(s.serverId)?.name}</td>
                <td dir="ltr">{s.ip}</td>
                <td>
                  <span dir="ltr" className="plan-badge">
                    {s.plan}
                  </span>
                </td>
                <td>
                  <Badge tone={subscriberTone[s.status]}>{s.status}</Badge>
                </td>
                <td dir="ltr">{s.usage}</td>
                <td className="date-cell" dir="ltr">
                  {s.expiry}
                </td>
                <td>
                  <button className="text-link" onClick={() => setDetail(s)}>
                    التفاصيل
                    <ArrowLeft size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && (
          <div className="empty-state">
            {visible.length ? "لا يوجد مشتركون يطابقون البحث." : "لا يوجد مشتركون بعد."}
          </div>
        )}
      </div>
      <div className="table-footer">
        عرض {filtered.length} من {visible.length} مشترك
      </div>
      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>{detail?.name}</DialogTitle>
          <DialogDescription>تفاصيل الاشتراك</DialogDescription>
          {detail && (
            <dl className="detail-grid">
              <dt>اسم المستخدم</dt>
              <dd dir="ltr">{detail.username}</dd>
              <dt>السيرفر</dt>
              <dd dir="ltr">{serverOf(detail.serverId)?.name}</dd>
              <dt>عنوان IP</dt>
              <dd dir="ltr">{detail.ip}</dd>
              <dt>السرعة</dt>
              <dd dir="ltr">{detail.plan}</dd>
              <dt>الاستهلاك</dt>
              <dd dir="ltr">{detail.usage}</dd>
              <dt>انتهاء الاشتراك</dt>
              <dd dir="ltr">{detail.expiry}</dd>
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function SubscribersPage() {
  return (
    <DashboardShell title="المشتركون">
      <PageHeading
        title="المشتركون"
        description="مشتركو كل شبكة وسيرفرها، مع حالة الاتصال والاستهلاك."
      />
      <SubscriberTable />
    </DashboardShell>
  );
}

/** On a network's own address the page is fixed to that network. */
export function CustomerPage() {
  const { managers, plans, servers, session } = useDemo();
  const networkLabel =
    session.user?.role === "manager" ? session.user.subdomain : session.label;
  const [picked, setPicked] = useState(String(managers[0]?.id ?? ""));
  const manager = networkLabel
    ? managers.find((m) => m.subdomain === networkLabel)
    : (managers.find((m) => String(m.id) === picked) ?? managers[0]);
  if (!manager) {
    return (
      <DashboardShell title="لوحة صاحب الشبكة">
        <div className="empty-state">لا يوجد مدراء بعد.</div>
      </DashboardShell>
    );
  }
  const {
    plan,
    servers: own,
    subscribers,
    active,
    online,
    status,
  } = managerSummary(manager, plans, servers, isoToday());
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
      <div className="kpi-grid">
        <Kpi label="السيرفرات" value={n(own.length)} icon={Server} />
        <Kpi label="إجمالي المشتركين" value={n(subscribers)} icon={Users} tone="blue" />
        <Kpi label="المشتركون النشطون" value={n(active)} icon={UserCheck} tone="orange" />
        <Kpi label="المتصلون الآن" value={n(online)} icon={Wifi} tone="violet" />
      </div>
      <h2 className="section-title">السيرفرات — كل سيرفر ببياناته</h2>
      <div className="server-grid">
        {own.map((s) => (
          <ServerCard key={s.id} server={s} />
        ))}
      </div>
      {own.length === 0 && <div className="info-box">لا يوجد سيرفر لهذه الشبكة بعد.</div>}
      <h2 className="section-title">مشتركو {manager.network}</h2>
      <SubscriberTable managerId={manager.id} />
    </DashboardShell>
  );
}

export function ReportsPage() {
  const { managers, plans, servers } = useDemo();
  const today = isoToday();
  const peak = Math.max(1, ...servers.map((s) => s.online));
  return (
    <DashboardShell title="التقارير">
      <PageHeading title="التقارير" description="استخدام حدود الخطط والمتصلون على كل سيرفر." />
      <section className="panel" style={{ padding: 21 }}>
        <h2>استخدام حد المشتركين لكل شبكة</h2>
        {managers.map((m) => {
          const { plan, active } = managerSummary(m, plans, servers, today);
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
