import { Cpu, HardDrive, MemoryStick, Network, Play, Power, RotateCw, Square } from "lucide-react";
import { useState } from "react";
import { serviceInfo, type ServiceKey } from "./data";
import { useHost } from "./host";
import { isoToday, managerSummary } from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { Badge, Kpi, Meter, PingValue, RadiusBadge } from "./ui";

const serviceKeys: ServiceKey[] = ["freeradius", "accounting", "tunnel"];

export function MonitorPage() {
  const { services, setService, managers, plans, servers, subscribers, updateManager } =
    useDemo();
  const [restarted, setRestarted] = useState<ServiceKey | null>(null);
  const host = useHost(true);
  const today = isoToday();
  return (
    <DashboardShell title="المراقبة والخدمات">
      <PageHeading
        title="المراقبة والخدمات"
        description="استهلاك الخادم، حالة الخدمات، وريديس كل شبكة لوحدها."
      />
      <div className="kpi-grid">
        <Kpi label="معالج الخادم" value={host.cpu} icon={Cpu} />
        <Kpi label="الذاكرة" value={host.ram} icon={MemoryStick} tone="blue" />
        <Kpi label="القرص" value={host.disk} icon={HardDrive} tone="violet" />
        <Kpi
          label={host.extra.label}
          value={host.extra.value}
          {...(host.extra.hint ? { hint: host.extra.hint } : {})}
          icon={Network}
          tone="orange"
        />
      </div>
      <div className="service-grid">
        {serviceKeys.map((key) => {
          const running = host.services ? host.services[key] : services[key];
          return (
            <section className="panel service-card" key={key}>
              <h2>
                {serviceInfo[key].name}
                <Badge tone={running ? "success" : "danger"}>{running ? "يعمل" : "متوقف"}</Badge>
              </h2>
              <p>{serviceInfo[key].detail}</p>
              {host.services && (
                <p className="date-cell" style={{ whiteSpace: "normal" }}>
                  الحالة مقروءة من الخادم مباشرة. التشغيل والإيقاف من طرفية الخادم.
                </p>
              )}
              {!host.services && (
                <div className="button-row">
                  <button
                    className="secondary-button small-button"
                    disabled={running}
                    aria-label={`تشغيل ${serviceInfo[key].name}`}
                    onClick={() => setService(key, true)}
                  >
                    <Play size={14} />
                    تشغيل
                  </button>
                  <button
                    className="secondary-button small-button danger-button"
                    disabled={!running}
                    aria-label={`إيقاف ${serviceInfo[key].name}`}
                    onClick={() => setService(key, false)}
                  >
                    <Square size={14} />
                    إيقاف التشغيل
                  </button>
                  <button
                    className="secondary-button small-button"
                    aria-label={`إعادة تشغيل ${serviceInfo[key].name}`}
                    onClick={() => {
                      setService(key, true);
                      setRestarted(key);
                    }}
                  >
                    <RotateCw size={14} />
                    إعادة التشغيل
                  </button>
                </div>
              )}
              {restarted === key && <p className="form-success">تمت إعادة التشغيل.</p>}
            </section>
          );
        })}
      </div>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>ريديس كل شبكة</h2>
            <p>إيقاف شبكة لا يؤثر على باقي الشبكات</p>
          </div>
        </div>
        <div className="table-scroll" style={{ marginTop: 16 }}>
          <table>
            <thead>
              <tr>
                <th>الشبكة</th>
                <th>النشطون / الحد</th>
                <th>الحالة</th>
                <th>السبب</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {managers.map((m) => {
                const { plan, active, status } = managerSummary(m, plans, servers, subscribers, today);
                return (
                  <tr key={m.id}>
                    <td>
                      <div className="owner-cell">
                        <strong>{m.network}</strong>
                        <small>{m.name}</small>
                      </div>
                    </td>
                    <td dir="ltr">
                      {active.toLocaleString("en-US")} /{" "}
                      {plan && plan.maxActiveSubscribers > 0
                        ? plan.maxActiveSubscribers.toLocaleString("en-US")
                        : "∞"}
                    </td>
                    <td>
                      <RadiusBadge status={status} />
                    </td>
                    <td className="date-cell" style={{ whiteSpace: "normal", minWidth: 220 }}>
                      {status.reason}
                    </td>
                    <td>
                      <button
                        className="text-link"
                        aria-label={`${m.suspended ? "تشغيل" : "إيقاف"} ريديس ${m.network}`}
                        onClick={() => updateManager(m.id, { suspended: !m.suspended })}
                      >
                        <Power size={14} />
                        {m.suspended ? "تشغيل" : "إيقاف"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel" style={{ marginTop: 22 }}>
        <div className="panel-header">
          <div>
            <h2>استهلاك السيرفرات</h2>
            <p>المعالج والذاكرة والقرص لكل راوتر</p>
          </div>
        </div>
        <div className="table-scroll" style={{ marginTop: 16 }}>
          <table>
            <thead>
              <tr>
                <th>السيرفر</th>
                <th>تابع لـ</th>
                <th>المعالج</th>
                <th>الذاكرة</th>
                <th>القرص</th>
                <th>حركة البيانات</th>
                <th>ping</th>
              </tr>
            </thead>
            <tbody>
              {servers.map((s) => (
                <tr key={s.id}>
                  <td dir="ltr">{s.name}</td>
                  <td>{managers.find((m) => m.id === s.managerId)?.name ?? "—"}</td>
                  {([s.cpu, s.ram, s.disk] as const).map((value, i) => (
                    <td key={i}>
                      <div className="meter-line" style={{ marginTop: 0, minWidth: 110 }}>
                        <Meter value={value} label={`${["معالج", "ذاكرة", "قرص"][i]} ${s.name}`} />
                        <b dir="ltr">{value}%</b>
                      </div>
                    </td>
                  ))}
                  <td dir="ltr">
                    ↓ {s.rx} · ↑ {s.tx} Mbps
                  </td>
                  <td>
                    <PingValue ping={s.ping} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </DashboardShell>
  );
}
