import { Server } from "lucide-react";
import { NOT_IN_PLAN, tunnelLabel } from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { Badge, EmptyState, PingValue, RouterRefresh, TunnelBadge, type Tone } from "./ui";

const n = (value: number) => value.toLocaleString("en-US");

const stateTone: Record<string, Tone> = {
  مقبول: "success",
  "بانتظار الربط": "warning",
  موقوف: "danger",
};

/** A network's routers as RADIUS knows them: each one is a NAS with its own address. */
export function NasPage() {
  const { managers, servers, packages, subscribers, session, can } = useDemo();
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const own = ownerView ? managers[0] : undefined;
  const rows = servers.filter((s) => own === undefined || s.managerId === own.id);
  const networkOf = (id: number) => managers.find((m) => m.id === id)?.network ?? "—";
  if (!can("nas")) return <DashboardShell title="سيرفرات NAS"><p className="info-box">{NOT_IN_PLAN}</p></DashboardShell>;
  return (
    <DashboardShell title="سيرفرات NAS">
      <PageHeading
        title="سيرفرات NAS"
        description="راوترات MikroTik التي يدخل منها مشتركوك. اختر أحدها في الباقة أو المشترك أو الكرت لقفل الدخول عليه."
      />
      <RouterRefresh />
      <section className="panel">
        {rows.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>السيرفر</th>
                  {!ownerView && <th>الشبكة</th>}
                  <th>عنوان NAS</th>
                  <th>النوع</th>
                  <th>الحالة</th>
                  <th>اتصال النفق</th>
                  <th>Ping</th>
                  <th>الأونلاين</th>
                  <th>مقفلون عليه</th>
                  <th>باقات مقفلة عليه</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="owner-cell">
                        <strong dir="ltr">{s.name}</strong>
                        <small dir="ltr">#{s.id}</small>
                      </div>
                    </td>
                    {!ownerView && <td>{networkOf(s.managerId)}</td>}
                    <td dir="ltr" className="code-cell">
                      {s.ip}
                    </td>
                    <td dir="ltr">
                      {s.model} · RouterOS {s.routeros} · {tunnelLabel(s.tunnel)}
                    </td>
                    <td>
                      <Badge tone={stateTone[s.state] ?? "neutral"}>{s.state}</Badge>
                    </td>
                    <td>
                      <TunnelBadge server={s} />
                    </td>
                    <td>
                      <PingValue ping={s.ping} />
                    </td>
                    <td>{n(s.online)}</td>
                    <td>{n(subscribers.filter((u) => u.serverId === s.id).length)}</td>
                    <td>{n(packages.filter((p) => p.serverId === s.id).length)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length === 0 && (
          <EmptyState
            icon={Server}
            title="لا يوجد سيرفر لهذه الشبكة بعد"
            text="إضافة السيرفرات تتم من إدارة المنصة. بعد إضافة أول راوتر يظهر هنا بعنوانه داخل النفق."
          />
        )}
      </section>
    </DashboardShell>
  );
}
