import { Server } from "lucide-react";
import { NOT_IN_PLAN } from "./rules";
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
  const { managers, servers, session, can } = useDemo();
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const own = ownerView ? managers[0] : undefined;
  const rows = servers.filter((s) => own === undefined || s.managerId === own.id);
  const networkOf = (id: number) => managers.find((m) => m.id === id)?.network ?? "—";
  if (!can("nas"))
    return (
      <DashboardShell title="سيرفرات NAS">
        <p className="info-box">{NOT_IN_PLAN}</p>
      </DashboardShell>
    );
  return (
    <DashboardShell title="سيرفرات NAS">
      <PageHeading title="سيرفرات NAS" description="سيرفرات شبكتك، حالة النفق والجلسات المتصلة بكل سيرفر." />
      <RouterRefresh />
      <section className="panel nas-panel">
        <div className="panel-header">
          <div>
            <h2>سيرفرات الشبكة</h2>
            <p>حالة الاتصال والجلسات الحالية</p>
          </div>
          <Badge tone="neutral">{n(rows.length)} سيرفر</Badge>
        </div>
        {rows.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>السيرفر</th>
                  {!ownerView && <th>الشبكة</th>}
                  <th>الايبي/الهوست</th>
                  <th>الحالة</th>
                  <th>حالة الاتصال</th>
                  <th>Ping</th>
                  <th>الأونلاين</th>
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
                    <td>
                      <Badge tone={stateTone[s.state] ?? "neutral"}>{s.state}</Badge>
                    </td>
                    <td>
                      <TunnelBadge server={s} />
                    </td>
                    <td>
                      <PingValue ping={s.ping} />
                    </td>
                    <td>
                      <span className="session-number" dir="ltr">
                        {n(s.online)}
                      </span>
                    </td>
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
            text="إضافة السيرفرات تتم من إدارة المنصة. بعد إضافة أول سيرفر يظهر هنا بعنوانه داخل الهوست."
          />
        )}
      </section>
    </DashboardShell>
  );
}
