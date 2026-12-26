import { Cpu, HardDrive, MemoryStick, Network, Play, Power, RotateCw, Square } from "lucide-react";
import { useState } from "react";
import { SERVICE_KEYS, serviceInfo, type ServiceKey } from "./data";
import { useHost } from "./host";
import { isoToday, isoNow, managerSummary, monitoringState, momentLabel, expiryLabel, RESTART_NOTE, type RestartUnit, type Subscriber } from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { confirmAction } from "./confirm-action";
import { Badge, Kpi, Meter, PingValue, RadiusBadge } from "./ui";

const serviceKeys = SERVICE_KEYS;
/** The service behind each card that may be restarted; the database and the site itself never. */
const RESTART_OF: Partial<Record<ServiceKey, RestartUnit>> = {
  freeradius: "freeradius",
  tunnel: "xl2tpd",
  ipsec: "ipsec",
  caddy: "caddy",
};

export function MonitorPage() {
  const { services, setService, managers, plans, servers, subscribers, cards, settings, updateManager, restartService } =
    useDemo();
  const [outcome, setOutcome] = useState<{ key: ServiceKey; error: string } | null>(null);
  const [restarted, setRestarted] = useState<ServiceKey | null>(null);
  const host = useHost(true);
  const today = isoToday();
  return (
    <DashboardShell title="المراقبة والخدمات">
      <PageHeading
        title="المراقبة والخدمات"
        description="استهلاك الخادم، حالة الخدمات، وRADIUS كل شبكة لوحدها."
      />
      <div className="kpi-grid">
        <Kpi label="معالج الخادم" value={host.cpu} hint={host.cpuDetail} icon={Cpu} />
        <Kpi label="الذاكرة (RAM)" value={host.ram} hint={host.ramDetail} icon={MemoryStick} tone="blue" />
        <Kpi label="القرص" value={host.disk} hint={host.diskDetail} icon={HardDrive} tone="violet" />
        <Kpi label="مدة تشغيل الخادم" value={host.uptime} icon={Network} tone="orange" wording />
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
                  الحالة مقروءة من الخادم مباشرة.
                </p>
              )}
              {host.services && RESTART_OF[key] && (
                <div className="button-row">
                  <button
                    type="button"
                    className="secondary-button small-button"
                    aria-label={`إعادة تشغيل ${serviceInfo[key].name}`}
                    onClick={() => {
                      const unit = RESTART_OF[key];
                      if (!unit) return;
                      confirmAction(`إعادة تشغيل ${serviceInfo[key].name}`, RESTART_NOTE[unit], async () => {
                        const result = await restartService(unit);
                        setOutcome({ key, error: result.ok ? "" : result.error });
                      });
                    }}
                  >
                    <RotateCw size={14} />
                    إعادة تشغيل
                  </button>
                </div>
              )}
              {outcome?.key === key &&
                (outcome.error ? (
                  <p className="form-error" role="alert">
                    {outcome.error}
                  </p>
                ) : (
                  <p className="form-success" role="status">
                    {key === "caddy" ? "يُعاد تشغيله خلال ثوانٍ." : "تمت إعادة التشغيل والخدمة تعمل."}
                  </p>
                ))}
              {!host.services && (
                <div className="button-row">
                  <button
                    className="secondary-button small-button"
                    disabled={running}
                    aria-label={`تشغيل ${serviceInfo[key].name}`}
                    onClick={() => confirmAction(`تشغيل ${serviceInfo[key].name}`, "سيتم تشغيل الخدمة المحددة.", () => setService(key, true))}
                  >
                    <Play size={14} />
                    تشغيل
                  </button>
                  <button
                    className="secondary-button small-button danger-button"
                    disabled={!running}
                    aria-label={`إيقاف ${serviceInfo[key].name}`}
                    onClick={() => confirmAction(`إيقاف ${serviceInfo[key].name}`, "إيقاف الخدمة قد يؤثر على الاتصال. هل تريد المتابعة؟", () => setService(key, false))}
                  >
                    <Square size={14} />
                    إيقاف التشغيل
                  </button>
                  <button
                    className="secondary-button small-button"
                    aria-label={`إعادة تشغيل ${serviceInfo[key].name}`}
                    onClick={() => confirmAction(`إعادة تشغيل ${serviceInfo[key].name}`, "قد ينقطع الاتصال أثناء إعادة التشغيل.", () => {
                      setService(key, true);
                      setRestarted(key);
                    })}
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
            <h2>RADIUS كل شبكة</h2>
            <p>إيقاف شبكة لا يؤثر على باقي الشبكات</p>
          </div>
        </div>
        <div className="table-scroll" style={{ marginTop: 16 }}>
          <table>
            <thead>
              <tr>
                <th />
                <th>الشبكة</th>
                <th>النشطون / الحد</th>
                <th>الحالة</th>
                <th>السبب</th>
              </tr>
            </thead>
            <tbody>
              {managers.map((m) => {
                const { plan, active, status } = managerSummary(m, plans, servers, subscribers, today);
                return (
                  <tr key={m.id}>
                    <td>
                      <button
                        className="text-link"
                        aria-label={`${m.suspended ? "تشغيل" : "إيقاف"} RADIUS ${m.network}`}
                        onClick={() => confirmAction(m.suspended ? "تشغيل RADIUS الشبكة" : "إيقاف RADIUS الشبكة", `الشبكة ${m.network} — سيؤثر الإجراء على حساباتها.`, () => updateManager(m.id, { suspended: !m.suspended }))}
                      >
                        <Power size={14} />
                        {m.suspended ? "تشغيل" : "إيقاف"}
                      </button>
                    </td>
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
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel account-monitor-panel" style={{ marginTop: 22 }}>
        <div className="panel-header"><div><h2>سجل مراقبة الحسابات</h2><p>الحالة الحالية للمشتركين والكروت ووقت آخر دخول</p></div></div>
        <div className="table-scroll"><table><thead><tr><th>الحساب</th><th>الفئة</th><th>الحالة</th><th>آخر دخول</th><th>انتهاء الاشتراك</th></tr></thead>
          <tbody>{[...new Map([...subscribers, ...cards].map((s) => [s.id, s])).values()].map((s: Subscriber) => {
            const label = monitoringState(s, isoNow());
            return <tr key={s.id}><td dir="ltr">{s.username}</td><td>{s.batchId === null ? "مشترك" : "كرت"}</td>
              <td><Badge tone={label === "متصل" ? "success" : label === "منتهي" ? "danger" : label === "موقوف" ? "warning" : "neutral"}>{label}</Badge></td>
              <td dir="ltr">{s.lastLoginAt ? momentLabel(s.lastLoginAt, settings.timezone) : "لم يدخل بعد"}</td>
              <td dir="ltr">{expiryLabel(s.expiresAt, settings.timezone)}</td></tr>;
          })}</tbody></table></div>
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
