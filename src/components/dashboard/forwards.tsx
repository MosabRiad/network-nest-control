import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Power, ShieldAlert, Trash2, Waypoints } from "lucide-react";
import { confirmAction } from "./confirm-action";
import {
  FORWARD_DURATIONS,
  FORWARD_PORT_MAX,
  FORWARD_PORT_MIN,
  FORWARD_STATE_LABEL,
  forwardProblem,
  forwardState,
  momentLabel,
  type ForwardProtocol,
  type ForwardState,
} from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { Badge, CopyButton, EmptyState, FormSelect, NumberInput, type Tone } from "./ui";

const STATE_TONE: Record<ForwardState, Tone> = { open: "success", off: "neutral", expired: "warning" };

/** The administration's port forwards: a port on the VPS that leads to one router's port. */
export function ForwardsPage() {
  const { session, servers, managers, settings, loadForwards, addForward, switchForward, removeForward } =
    useDemo();
  const admin = session.user?.role === "admin" || (!session.live && session.label === null);
  const list = useQuery({
    queryKey: ["forwards"],
    queryFn: loadForwards,
    enabled: admin,
    // A forward that closes by itself changes state without anyone pressing a button.
    refetchInterval: 30_000,
  });
  const [serverId, setServerId] = useState("");
  const [protocol, setProtocol] = useState<ForwardProtocol>("tcp");
  const [manual, setManual] = useState(false);
  const [externalPort, setExternalPort] = useState(FORWARD_PORT_MIN);
  const [internalPort, setInternalPort] = useState(8291);
  const [autoMinutes, setAutoMinutes] = useState(60);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!admin) {
    return (
      <DashboardShell title="توجيه البورتات">
        <section className="panel">
          <EmptyState icon={ShieldAlert} title="توجيه البورتات لإدارة المنصة فقط" />
        </section>
      </DashboardShell>
    );
  }
  const forwards = list.data?.ok ? list.data.forwards : [];
  const chosen = servers.find((s) => String(s.id) === serverId) ?? servers[0];
  const draft = {
    serverId: chosen?.id ?? 0,
    protocol,
    externalPort: manual ? externalPort : 0,
    internalPort,
    autoMinutes,
  };
  const problem = forwardProblem(draft, forwards);
  const done = async (work: Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(true);
    const result = await work;
    setError(result.ok ? "" : result.error);
    await list.refetch();
    setBusy(false);
  };
  const now = Date.now();
  return (
    <DashboardShell title="توجيه البورتات">
      <PageHeading
        title="توجيه البورتات"
        description="بورت على الخادم يوصلك إلى Winbox أو أي خدمة على راوتر من خارج الشبكة."
      />
      <section className="panel forward-panel">
        <div className="panel-header">
          <div>
            <h2>توجيه جديد</h2>
            <p>اختر السيرفر والبورت، ثم ادخل من العنوان الذي يظهر في القائمة.</p>
          </div>
        </div>
        {servers.length === 0 ? (
          <EmptyState icon={Waypoints} title="لا يوجد سيرفر بعد" text="أضف راوتراً من صفحة السيرفرات أولاً." />
        ) : (
          <form
            className="forward-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!problem) void done(addForward(draft));
            }}
          >
            <FormSelect
              label="السيرفر"
              value={String(chosen?.id ?? "")}
              onChange={setServerId}
              options={servers.map((s) => ({
                value: String(s.id),
                label: `${s.name} — ${managers.find((m) => m.id === s.managerId)?.network ?? ""}`,
              }))}
            />
            <FormSelect
              label="البروتوكول"
              value={protocol}
              onChange={(value) => setProtocol(value === "udp" ? "udp" : "tcp")}
              options={[
                { value: "tcp", label: "TCP" },
                { value: "udp", label: "UDP" },
              ]}
            />
            <FormSelect
              label="البورت الخارجي"
              value={manual ? "manual" : "auto"}
              onChange={(value) => setManual(value === "manual")}
              options={[
                { value: "auto", label: "تلقائي (بورت حر من النطاق)" },
                { value: "manual", label: "أكتبه بنفسي" },
              ]}
            />
            {manual && (
              <label className="form-field">
                <span>
                  رقم البورت الخارجي (<span dir="ltr">{FORWARD_PORT_MIN}–{FORWARD_PORT_MAX}</span>)
                </span>
                <NumberInput
                  dir="ltr"
                  min={FORWARD_PORT_MIN}
                  max={FORWARD_PORT_MAX}
                  value={externalPort}
                  onChange={setExternalPort}
                />
              </label>
            )}
            <label className="form-field">
              <span>البورت الداخلي على الراوتر (Winbox = 8291)</span>
              <NumberInput dir="ltr" min={1} max={65535} value={internalPort} onChange={setInternalPort} />
            </label>
            <FormSelect
              label="إغلاق تلقائي بعد"
              value={String(autoMinutes)}
              onChange={(value) => setAutoMinutes(Number(value))}
              options={FORWARD_DURATIONS.map((d) => ({ value: String(d.minutes), label: d.label }))}
            />
            <div className="button-row forward-submit">
              <button type="submit" className="primary-button" disabled={busy || problem !== null}>
                <Plus size={17} />
                فتح التوجيه
              </button>
              {problem && <small className="text-danger">{problem}</small>}
            </div>
          </form>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {list.data && !list.data.ok && (
          <p className="form-error" role="alert">
            {list.data.error}
          </p>
        )}
        <div className="info-box">
          <ShieldAlert size={18} /> البورت المفتوح يصل إليه أي أحد على الإنترنت، فاجعل كلمة مرور الراوتر
          قوية وأغلق التوجيه عند الانتهاء. يلزم مرة واحدة فتح النطاق{" "}
          <b dir="ltr">
            {FORWARD_PORT_MIN}–{FORWARD_PORT_MAX}
          </b>{" "}
          في جدار الاستضافة (إن كان مفعّلاً)، وأن يقبل الراوتر الدخول من عنوان الخادم{" "}
          <b dir="ltr">{settings.radiusIp}</b>.
        </div>
      </section>
      <section className="panel" style={{ marginTop: 22 }}>
        <div className="panel-header">
          <div>
            <h2>التوجيهات</h2>
            <p>انسخ العنوان والصقه في Winbox.</p>
          </div>
        </div>
        {forwards.length === 0 ? (
          <EmptyState
            icon={Waypoints}
            title="لا يوجد توجيه بعد"
            text="افتح أول توجيه من النموذج في الأعلى ليظهر عنوانه هنا."
          />
        ) : (
          <div className="table-scroll" style={{ marginTop: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>السيرفر</th>
                  <th>العنوان من الخارج</th>
                  <th>البروتوكول</th>
                  <th>بورت الراوتر</th>
                  <th>الحالة</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {forwards.map((f) => {
                  const server = servers.find((s) => s.id === f.serverId);
                  const state = forwardState(f, now);
                  const address = `${settings.vpnHost}:${f.externalPort}`;
                  return (
                    <tr key={f.id}>
                      <td dir="ltr">{server?.name ?? "—"}</td>
                      <td>
                        <span className="forward-address">
                          <b dir="ltr">{address}</b>
                          <CopyButton text={address} label="نسخ العنوان" />
                        </span>
                      </td>
                      <td dir="ltr">{f.protocol.toUpperCase()}</td>
                      <td dir="ltr">{f.internalPort}</td>
                      <td>
                        <Badge tone={STATE_TONE[state]}>{FORWARD_STATE_LABEL[state]}</Badge>
                        {state === "open" && f.expiresAt && (
                          <small className="date-cell" style={{ display: "block" }}>
                            يُغلق <span dir="ltr">{momentLabel(f.expiresAt, settings.timezone)}</span>
                          </small>
                        )}
                      </td>
                      <td>
                        <div className="button-row">
                          <button
                            type="button"
                            className="secondary-button small-button"
                            disabled={busy}
                            aria-label={`${state === "open" ? "إيقاف" : "تشغيل"} التوجيه ${address}`}
                            onClick={() => void done(switchForward(f.id, state !== "open"))}
                          >
                            <Power size={14} />
                            {state === "open" ? "إيقاف" : "تشغيل"}
                          </button>
                          <button
                            type="button"
                            className="secondary-button small-button danger-button"
                            disabled={busy}
                            aria-label={`حذف التوجيه ${address}`}
                            onClick={() =>
                              confirmAction("حذف التوجيه", `سيُغلق البورت ${address} ويُحذف.`, () =>
                                done(removeForward(f.id)),
                              )
                            }
                          >
                            <Trash2 size={14} />
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}
