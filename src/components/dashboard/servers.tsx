import { useState } from "react";
import {
  KeyRound,
  Plus,
  Server as ServerIcon,
  Terminal,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  generateActivationScript,
  generateRemovalScript,
  generateVpsCommands,
  tunnelLabel,
  type Credentials,
  type RouterOs,
  type Server,
  type Tunnel,
} from "./rules";
import { DashboardShell, PageHeading, SearchField } from "./shell";
import { useDemo } from "./store";
import {
  Badge,
  CopyButton,
  EmptyState,
  FormSelect,
  Kpi,
  LossValue,
  Meter,
  PingValue,
  RouterRefresh,
  TunnelBadge,
} from "./ui";

const n = (value: number) => value.toLocaleString("en-US");
const stateTone = { مقبول: "success", "بانتظار الربط": "warning", موقوف: "danger" } as const;

export function ServersPage() {
  const { servers, managers, settings, addServer, serverCredentials, updateServer, removeServer } =
    useDemo();
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("all");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({
    managerId: "",
    name: "",
    routeros: "v7" as RouterOs,
    tunnel: "l2tp" as Tunnel,
    model: "",
  });
  const [error, setError] = useState("");
  // The plan's server limit was reached: the administration may confirm and add anyway.
  const [overLimit, setOverLimit] = useState(false);
  const [script, setScript] = useState<{
    serverId: number;
    cred: Credentials | null;
    error: string;
  } | null>(null);
  const [renewAsk, setRenewAsk] = useState(false);
  const [mode, setMode] = useState<"activate" | "vps" | "remove">("activate");
  const [detailId, setDetailId] = useState<number | null>(null);

  const managerName = (id: number) => managers.find((m) => m.id === id)?.name ?? "—";
  const rows = servers.filter(
    (s) =>
      `${s.name} ${s.ip} ${s.id} ${managerName(s.managerId)}`
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      (owner === "all" || String(s.managerId) === owner),
  );
  const scriptServer = script ? servers.find((s) => s.id === script.serverId) : undefined;
  const detail = detailId === null ? undefined : servers.find((s) => s.id === detailId);
  const cred = script?.cred ?? null;
  const scriptText = !scriptServer
    ? ""
    : mode === "remove"
      ? generateRemovalScript(scriptServer, managerName(scriptServer.managerId))
      : !cred
        ? ""
        : mode === "activate"
          ? generateActivationScript(
              scriptServer,
              managerName(scriptServer.managerId),
              settings,
              cred,
            )
          : generateVpsCommands(scriptServer, cred);
  const needsIpsecKey =
    mode === "activate" && scriptServer?.tunnel === "l2tp" && !settings.ipsecSecret;
  const copyLabel = {
    activate: "نسخ سكريبت التفعيل",
    vps: "نسخ أوامر الخادم",
    remove: "نسخ سكريبت الإزالة",
  }[mode];
  // A router keeps the same keys every time its script is opened; `renew` draws new ones.
  const loadKeys = (serverId: number, renew: boolean) => {
    setRenewAsk(false);
    setScript((open) => ({
      serverId,
      cred: open?.serverId === serverId ? open.cred : null,
      error: "",
    }));
    void serverCredentials(serverId, renew).then((result) =>
      setScript((open) =>
        open?.serverId !== serverId
          ? open
          : result.ok
            ? { serverId, cred: result.cred, error: "" }
            : { ...open, error: result.error },
      ),
    );
  };
  const openScript = (server: Server) => {
    setMode("activate");
    loadKeys(server.id, false);
  };
  const submitServer = (pass: boolean) => {
    const result = addServer({
      managerId: Number(form.managerId),
      name: form.name.trim(),
      routeros: form.routeros,
      tunnel: form.tunnel,
      model: form.model.trim() || "MikroTik",
      overLimit: pass,
    });
    if (!result.ok) {
      setError(result.error);
      setOverLimit(result.limit);
      return;
    }
    setAdding(false);
    openScript(result.server);
  };
  const openForm = () => {
    setForm({
      managerId: String(managers[0]?.id ?? ""),
      name: "",
      routeros: "v7",
      tunnel: settings.defaultTunnel,
      model: "",
    });
    setError("");
    setOverLimit(false);
    setAdding(true);
  };

  return (
    <DashboardShell title="السيرفرات">
      <PageHeading
        title="السيرفرات"
        description="راوترات MikroTik المرتبطة بالمنصة. إضافة السيرفرات من الإدارة فقط."
      >
        <button className="primary-button" onClick={openForm}>
          <Plus size={17} />
          إضافة سيرفر
        </button>
      </PageHeading>
      <div className="kpi-grid">
        <Kpi label="إجمالي السيرفرات" value={n(servers.length)} icon={ServerIcon} />
        <Kpi
          label="متصلة"
          value={n(servers.filter((s) => s.ping !== null && s.state !== "موقوف").length)}
          icon={Wifi}
          tone="blue"
        />
        <Kpi
          label="غير متصلة"
          value={n(servers.filter((s) => s.ping === null || s.state === "موقوف").length)}
          icon={WifiOff}
          tone="pink"
        />
        <Kpi
          label="الأونلاين الآن"
          value={n(servers.reduce((sum, s) => sum + s.online, 0))}
          icon={Wifi}
          tone="violet"
        />
      </div>
      <RouterRefresh />
      <section className="panel">
        <div className="table-toolbar">
          <SearchField
            value={q}
            onChange={setQ}
            placeholder="ابحث باسم السيرفر أو الآيبي أو المدير..."
          />
          <div style={{ width: 170 }}>
            <FormSelect
              label="تصفية حسب المدير"
              value={owner}
              onChange={setOwner}
              options={[
                { value: "all", label: "كل المدراء" },
                ...managers.map((m) => ({ value: String(m.id), label: m.name })),
              ]}
            />
          </div>
        </div>
        <p className="table-count">اجمالي النتائج ({rows.length}) صف</p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>إسم السيرفر</th>
                <th>الآيبي/الهوست</th>
                <th>المشتركين</th>
                <th>الأونلاين</th>
                <th>اتصال النفق</th>
                <th>الحالة</th>
                <th>ping</th>
                <th>packet loss</th>
                <th>أنشئ بواسطة</th>
                <th>تابع لـ</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td dir="ltr">{s.id}</td>
                  <td dir="ltr">
                    <strong>{s.name}</strong>
                  </td>
                  <td dir="ltr">{s.ip}</td>
                  <td>{n(s.subscribers)}</td>
                  <td>{n(s.online)}</td>
                  <td>
                    <TunnelBadge server={s} />
                  </td>
                  <td>
                    <Badge tone={stateTone[s.state]}>{s.state}</Badge>
                  </td>
                  <td>
                    <PingValue ping={s.ping} />
                  </td>
                  <td>
                    <LossValue loss={s.loss} />
                  </td>
                  <td>{s.createdBy}</td>
                  <td>{managerName(s.managerId)}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="text-link"
                        aria-label={`سكريبت ${s.name}`}
                        onClick={() => openScript(s)}
                      >
                        <Terminal size={14} />
                        السكريبت
                      </button>
                      <button
                        className="text-link"
                        aria-label={`تفاصيل ${s.name}`}
                        onClick={() => setDetailId(s.id)}
                      >
                        التفاصيل
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length &&
            (servers.length ? (
              <EmptyState icon={ServerIcon} title="لا توجد سيرفرات تطابق البحث" />
            ) : (
              <EmptyState
                icon={ServerIcon}
                title="لا توجد سيرفرات بعد"
                text="أضف راوتر MikroTik لأحد المدراء، ثم انسخ سكريبت التفعيل إلى Terminal الراوتر ليرتبط بالمنصة."
              >
                <button className="primary-button" onClick={openForm}>
                  <Plus size={17} />
                  إضافة سيرفر
                </button>
              </EmptyState>
            ))}
        </div>
      </section>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent dir="rtl">
          <DialogTitle>إضافة سيرفر</DialogTitle>
          <DialogDescription>
            يأخذ السيرفر رقماً وعنواناً داخلياً خاصاً به، ثم يظهر سكريبت التفعيل لنسخه.
          </DialogDescription>
          <form
            className="edit-form"
            onSubmit={(e) => {
              e.preventDefault();
              submitServer(false);
            }}
          >
            <FormSelect
              label="تابع للمدير"
              value={form.managerId}
              onChange={(managerId) => {
                setForm({ ...form, managerId });
                setError("");
                setOverLimit(false);
              }}
              options={managers.map((m) => ({
                value: String(m.id),
                label: `${m.name} — ${m.network}`,
              }))}
            />
            <div className="form-grid">
              <label>
                اسم السيرفر
                <input
                  required
                  dir="ltr"
                  pattern="[A-Za-z0-9._\-]{3,40}"
                  title="حروف إنجليزية وأرقام بدون مسافات"
                  placeholder="server-name-1"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <label>
                موديل الراوتر (اختياري)
                <input
                  dir="ltr"
                  placeholder="RB4011"
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                />
              </label>
            </div>
            <div className="form-grid">
              <FormSelect
                label="إصدار RouterOS"
                value={form.routeros}
                onChange={(v) => setForm({ ...form, routeros: v === "v6" ? "v6" : "v7" })}
                options={[
                  { value: "v7", label: "RouterOS v7" },
                  { value: "v6", label: "RouterOS v6" },
                ]}
              />
              <FormSelect
                label="نوع النفق"
                value={form.tunnel}
                onChange={(v) => setForm({ ...form, tunnel: v === "sstp" ? "sstp" : "l2tp" })}
                options={[
                  { value: "l2tp", label: "L2TP/IPsec (الافتراضي)" },
                  { value: "sstp", label: "SSTP" },
                ]}
              />
            </div>
            {error && <p className="form-error">{error}</p>}
            {overLimit ? (
              <>
                <div className="info-box">
                  حد الخطة للتنبيه فقط؛ الإدارة تستطيع إضافة السيرفر فوق الحد. لرفع الحد نهائياً
                  عدّل «عدد السيرفرات» من صفحة الخطط (0 = بلا حد).
                </div>
                <button
                  className="primary-button"
                  type="button"
                  onClick={(e) => {
                    if (e.currentTarget.form?.reportValidity()) submitServer(true);
                  }}
                >
                  <Plus size={17} />
                  إضافة السيرفر متجاوزاً حد الخطة
                </button>
              </>
            ) : (
              <button className="primary-button" type="submit">
                <Plus size={17} />
                إضافة وإظهار السكريبت
              </button>
            )}
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!script && !!scriptServer} onOpenChange={(o) => {
          if (o) return;
          setScript(null);
          setRenewAsk(false);
        }}
      >
        <DialogContent dir="rtl" className="wide-dialog">
          <DialogTitle>
            سكريبت <span dir="ltr">{scriptServer?.name}</span>
          </DialogTitle>
          <DialogDescription>
            {mode === "vps"
              ? "نفّذ هذه الأوامر في طرفية الخادم (VPS) أولاً، ثم الصق سكريبت التفعيل في المايكروتيك."
              : "انسخه والصقه في Terminal المايكروتيك."}{" "}
            RouterOS {scriptServer?.routeros} · {scriptServer && tunnelLabel(scriptServer.tunnel)}
          </DialogDescription>
          <div className="button-row">
            <div className="segmented">
              <button aria-pressed={mode === "activate"} onClick={() => setMode("activate")}>
                سكريبت التفعيل
              </button>
              <button aria-pressed={mode === "vps"} onClick={() => setMode("vps")}>
                أوامر الخادم
              </button>
              <button aria-pressed={mode === "remove"} onClick={() => setMode("remove")}>
                سكريبت الإزالة
              </button>
            </div>
            {mode !== "remove" && cred && !renewAsk && (
              <button className="secondary-button small-button" onClick={() => setRenewAsk(true)}>
                <KeyRound size={14} />
                توليد مفاتيح جديدة
              </button>
            )}
          </div>
          {mode !== "remove" && renewAsk && script && (
            <div className="info-box" data-testid="renew-ask">
              المفاتيح الجديدة تُلغي الحالية: الراوتر المتصل سيتوقف حتى تنفّذ أوامر الخادم ثم سكريبت
              التفعيل من جديد.
              <div className="button-row" style={{ marginTop: 10 }}>
                <button
                  className="secondary-button small-button danger-button"
                  onClick={() => loadKeys(script.serverId, true)}
                >
                  نعم، ولّد مفاتيح جديدة
                </button>
                <button className="secondary-button small-button" onClick={() => setRenewAsk(false)}>
                  تراجع
                </button>
              </div>
            </div>
          )}
          {script?.error ? (
            <p className="form-error">{script.error}</p>
          ) : mode !== "remove" && !cred ? (
            <p className="table-count">جارٍ تجهيز مفاتيح السيرفر…</p>
          ) : needsIpsecKey ? (
            <p className="form-error" data-testid="ipsec-missing">
              أدخل مفتاح IPsec لخادم النفق من «إعدادات النظام ← ربط MikroTik والريديس» ليظهر سكريبت
              L2TP/IPsec.
            </p>
          ) : (
            <>
              <pre className="script-box" data-testid="script-box">
                {scriptText}
              </pre>
              <div className="button-row">
                <CopyButton key={scriptText} text={scriptText} label={copyLabel} />
              </div>
            </>
          )}
          {mode !== "remove" && (
            <div className="info-box">
              مفاتيح هذا السيرفر محفوظة: سكريبت التفعيل وأوامر الخادم يعرضان المفاتيح نفسها في كل
              مرة تفتح هذه النافذة، ولا تتغير إلا إذا ضغطت «توليد مفاتيح جديدة». نفّذ أوامر الخادم
              أولاً ثم الصق سكريبت التفعيل في المايكروتيك.
            </div>
          )}
          <div className="info-box">
            <strong>الدخول من خارج الشبكة:</strong> اتصل بالـ VPN الخاص بك على الخادم، ثم افتح
            Winbox على العنوان <span dir="ltr">{scriptServer?.ip}</span>. لا يُفتح أي منفذ Winbox
            على الإنترنت.
            <br />
            عنوان خادم النفق: <span dir="ltr">{settings.vpnHost}</span> (يمكن تعديله من إعدادات
            النظام).
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetailId(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>
            <span dir="ltr">{detail?.name}</span>
          </DialogTitle>
          <DialogDescription>حالة الاتصال واستهلاك الموارد لهذا السيرفر.</DialogDescription>
          {detail && (
            <>
              <dl className="detail-grid">
                <dt>تابع لـ</dt>
                <dd>{managerName(detail.managerId)}</dd>
                <dt>العنوان داخل النفق</dt>
                <dd dir="ltr">{detail.ip}</dd>
                <dt>الإصدار والنفق</dt>
                <dd dir="ltr">
                  RouterOS {detail.routeros} · {tunnelLabel(detail.tunnel)}
                </dd>
                <dt>الموديل</dt>
                <dd dir="ltr">{detail.model}</dd>
                <dt>منفذ API</dt>
                <dd dir="ltr">{detail.apiPort}</dd>
                <dt>حركة البيانات</dt>
                <dd dir="ltr">
                  ↓ {detail.rx} Mbps · ↑ {detail.tx} Mbps
                </dd>
              </dl>
              {(
                [
                  ["المعالج", detail.cpu],
                  ["الذاكرة", detail.ram],
                  ["القرص", detail.disk],
                ] as const
              ).map(([label, value]) => (
                <div className="meter-line" key={label}>
                  <span>{label}</span>
                  <Meter value={value} label={`${label} ${detail.name}`} />
                  <b dir="ltr">{value}%</b>
                </div>
              ))}
              <div className="button-row" style={{ marginTop: 18 }}>
                <button
                  className="secondary-button small-button"
                  onClick={() =>
                    updateServer(detail.id, { state: detail.state === "موقوف" ? "مقبول" : "موقوف" })
                  }
                >
                  {detail.state === "موقوف" ? "قبول السيرفر" : "إيقاف السيرفر"}
                </button>
                <button
                  className="secondary-button small-button danger-button"
                  onClick={() => {
                    removeServer(detail.id);
                    setDetailId(null);
                  }}
                >
                  <Trash2 size={14} />
                  حذف السيرفر
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
