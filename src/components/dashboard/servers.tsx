import { confirmAction } from "./confirm-action";
import { useState } from "react";
import {
  History,
  KeyRound,
  Plus,
  RefreshCcw,
  Server as ServerIcon,
  Terminal,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  generateActivationScript,
  generateRemovalScript,
  generateVpsCommands,
  syncLabel,
  tunnelLabel,
  type Credentials,
  type RouterOs,
  type Server,
  type Tunnel,
} from "./rules";
import { DashboardShell, PageHeading, SearchField } from "./shell";
import { useDemo } from "./store";
import { TableTools } from "./table-tools";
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
  Tabs,
  TunnelBadge,
} from "./ui";

const n = (value: number) => value.toLocaleString("en-US");
const stateTone = { مقبول: "success", "بانتظار الربط": "warning", موقوف: "danger" } as const;

export function ServersPage() {
  const {
    servers,
    deletedServers,
    managers,
    settings,
    addServer,
    serverCredentials,
    updateServer,
    removeServer,
    resyncServer,
  } = useDemo();
  const [view, setView] = useState<"active" | "deleted">("active");
  const [link, setLink] = useState("all");
  // The router a permanent delete was asked for, until it is confirmed.
  const [removing, setRemoving] = useState<Server | null>(null);
  const [syncing, setSyncing] = useState<number | null>(null);
  const [syncNote, setSyncNote] = useState<{ ok: boolean; text: string } | null>(null);
  const resync = async (server: Server) => {
    setSyncing(server.id);
    setSyncNote(null);
    const result = await resyncServer(server.id);
    setSyncing(null);
    setSyncNote(
      result.ok ? { ok: true, text: `تمت مزامنة ${server.name} مع الخادم.` } : { ok: false, text: result.error },
    );
  };
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("all");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({
    managerId: "",
    name: "",
    routeros: "v7" as RouterOs,
    tunnel: "l2tp" as Tunnel,
    model: "",
    apiEnabled: true,
    snmpEnabled: false,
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
  const up = (s: Server) => s.ping !== null && s.state !== "موقوف";
  const rows = servers.filter(
    (s) =>
      `${s.name} ${s.ip} ${s.id} ${managerName(s.managerId)}`.toLowerCase().includes(q.toLowerCase()) &&
      (owner === "all" || String(s.managerId) === owner) &&
      (link === "all" ||
        (link === "up" && up(s)) ||
        (link === "down" && !up(s) && s.state !== "موقوف") ||
        (link === "stopped" && s.state === "موقوف") ||
        (link === "unsynced" && !s.synced)),
  );
  const gone = deletedServers.filter((s) =>
    `${s.name} ${s.ip} ${s.id} ${s.managerName}`.toLowerCase().includes(q.toLowerCase()),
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
          ? generateActivationScript(scriptServer, managerName(scriptServer.managerId), settings, cred)
          : generateVpsCommands(scriptServer, cred);
  const needsIpsecKey = mode === "activate" && scriptServer?.tunnel === "l2tp" && !settings.ipsecSecret;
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
      apiEnabled: form.apiEnabled,
      snmpEnabled: form.snmpEnabled,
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
      apiEnabled: true,
      snmpEnabled: false,
    });
    setError("");
    setOverLimit(false);
    setAdding(true);
  };

  return (
    <DashboardShell title="السيرفرات">
      <PageHeading title="السيرفرات" description="راوترات MikroTik المرتبطة بالمنصة..">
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
      {syncNote && (
        <p className={syncNote.ok ? "form-success" : "form-error"} role="status" data-testid="sync-note">
          {syncNote.text}
        </p>
      )}
      <section className="panel">
        <Tabs
          className="panel-tabs"
          label="عرض السيرفرات"
          value={view}
          onChange={setView}
          items={[
            { value: "active", label: "السيرفرات العاملة", count: servers.length, icon: ServerIcon },
            { value: "deleted", label: "السيرفرات المحذوفة", count: deletedServers.length, icon: History },
          ]}
        />
        <div className="table-toolbar">
          <SearchField value={q} onChange={setQ} placeholder="ابحث باسم السيرفر أو الآيبي أو المدير..." />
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
          {view === "active" && (
            <div style={{ width: 170 }}>
              <FormSelect
                label="تصفية حسب الحالة"
                value={link}
                onChange={setLink}
                options={[
                  { value: "all", label: "كل الحالات" },
                  { value: "up", label: "متصل" },
                  { value: "down", label: "غير متصل" },
                  { value: "stopped", label: "موقوف" },
                  { value: "unsynced", label: "غير متزامن" },
                ]}
              />
            </div>
          )}
        </div>
        {view === "deleted" && (
          <>
            <p className="table-count">
              سجل للعرض فقط: السيرفر المحذوف يُزال نهائياً من الخادم، وعنوانه متاح لسيرفر جديد.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>إسم السيرفر</th>
                    <th>العنوان الذي تحرّر</th>
                    <th>كان تابعاً لـ</th>
                    <th>حذفه</th>
                    <th>تاريخ الحذف</th>
                  </tr>
                </thead>
                <tbody>
                  {gone.map((s) => (
                    <tr key={`${s.id}-${s.deletedAt}-${s.name}`}>
                      <td dir="ltr">{s.id}</td>
                      <td dir="ltr">
                        <strong>{s.name}</strong>
                      </td>
                      <td dir="ltr">{s.ip}</td>
                      <td>{s.managerName || "—"}</td>
                      <td>{s.deletedBy}</td>
                      <td dir="ltr">{s.deletedAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!gone.length && (
                <EmptyState
                  icon={History}
                  title="لا توجد سيرفرات محذوفة"
                  text="عند حذف سيرفر يظهر هنا اسمه وعنوانه وتاريخ حذفه."
                />
              )}
            </div>
          </>
        )}
        {view === "active" && (
          <>
            <p className="table-count">اجمالي النتائج ({rows.length}) صف</p>
            <TableTools name="servers" />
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
                    <th>الخادم</th>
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
                        <Badge tone={syncLabel(s).tone}>{syncLabel(s).label}</Badge>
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
                          <button className="text-link" aria-label={`سكريبت ${s.name}`} onClick={() => openScript(s)}>
                            <Terminal size={14} />
                            السكريبت
                          </button>
                          {!s.synced && (
                            <button
                              className="text-link"
                              aria-label={`مزامنة ${s.name}`}
                              disabled={syncing === s.id}
                              onClick={() =>
                                confirmAction(
                                  "مزامنة السيرفر",
                                  `إعادة تسجيل ${s.name} على الخادم بإعداداته الحالية.`,
                                  () => resync(s),
                                )
                              }
                            >
                              <RefreshCcw size={14} />
                              {syncing === s.id ? "جارٍ…" : "مزامنة"}
                            </button>
                          )}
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
          </>
        )}
      </section>

      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>
            حذف <span dir="ltr">{removing?.name}</span> نهائياً
          </DialogTitle>
          <DialogDescription>
            يُحذف حساب النفق ومفتاح RADIUS من الخادم ويُقطع اتصال الراوتر، ثم يتحرر العنوان{" "}
            <span dir="ltr">{removing?.ip}</span> ليُعطى لسيرفر جديد. المشتركون والباقات المقفلة على هذا السيرفر يصبحون
            على أي سيرفر في الشبكة. لا يمكن التراجع.
          </DialogDescription>
          <div className="button-row">
            <button
              className="danger-button primary-button"
              onClick={() => {
                if (removing) removeServer(removing.id);
                setRemoving(null);
                setDetailId(null);
              }}
            >
              <Trash2 size={15} />
              تأكيد الحذف النهائي
            </button>
            <button className="secondary-button" onClick={() => setRemoving(null)}>
              إلغاء
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent dir="rtl">
          <DialogTitle>إضافة سيرفر</DialogTitle>
          <DialogDescription>
            يأخذ السيرفر رقماً وعنواناً داخلياً خاصاً به ويُسجَّل على الخادم تلقائياً، ثم يظهر سكريبت التفعيل لنسخه.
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
                موديل السيرفر (اختياري)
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
            <fieldset className="form-section">
              <legend>MikroTik API (اختياري)</legend>
              <div className="switch-row">
                <span id="api-label">
                  حساب API محدود للمنصة
                  <small>يضيفه السكريبت للقراءة من الراوتر، ولا يقبل الاتصال إلا من عنوان الريديس داخل النفق.</small>
                </span>
                <Switch
                  dir="ltr"
                  aria-labelledby="api-label"
                  checked={form.apiEnabled}
                  onCheckedChange={(apiEnabled) => setForm({ ...form, apiEnabled })}
                />
              </div>
            </fieldset>
            <fieldset className="form-section">
              <legend>SNMP (اختياري)</legend>
              <div className="switch-row">
                <span id="snmp-label">
                  تفعيل SNMP للقراءة فقط
                  <small>يولّد السكريبت Community خاصاً بهذا السيرفر، ولا يجيب إلا لعنوان الريديس داخل النفق.</small>
                </span>
                <Switch
                  dir="ltr"
                  aria-labelledby="snmp-label"
                  checked={form.snmpEnabled}
                  onCheckedChange={(snmpEnabled) => setForm({ ...form, snmpEnabled })}
                />
              </div>
            </fieldset>
            {error && <p className="form-error">{error}</p>}
            {overLimit ? (
              <>
                <div className="info-box">
                  حد الخطة للتنبيه فقط؛ الإدارة تستطيع إضافة السيرفر فوق الحد. لرفع الحد نهائياً عدّل «عدد السيرفرات» من
                  صفحة الخطط (0 = بلا حد).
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

      <Dialog
        open={!!script && !!scriptServer}
        onOpenChange={(o) => {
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
              ? "للتسجيل اليدوي فقط: اللوحة تسجّل السيرفر على الخادم تلقائياً، وهذه الأوامر بديل عند فشل المزامنة."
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
              المفاتيح الجديدة تُلغي الحالية: الراوتر المتصل سيتوقف حتى تنفّذ أوامر الخادم ثم سكريبت التفعيل من جديد.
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
              أدخل مفتاح IPsec لخادم النفق من «إعدادات النظام ← ربط MikroTik والريديس» ليظهر سكريبت L2TP/IPsec.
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
              مفاتيح هذا السيرفر محفوظة ولا تتغير إلا إذا ضغطت «توليد مفاتيح جديدة».{" "}
              {scriptServer?.synced
                ? "السيرفر مسجَّل على الخادم؛ الصق سكريبت التفعيل في المايكروتيك."
                : "السيرفر غير مسجَّل على الخادم بعد: اضغط «مزامنة» في قائمة السيرفرات، ثم الصق سكريبت التفعيل."}
            </div>
          )}
          <div className="info-box">
            <strong>الدخول من خارج الشبكة:</strong> اتصل بالـ VPN الخاص بك على الخادم، ثم افتح Winbox على العنوان{" "}
            <span dir="ltr">{scriptServer?.ip}</span>. لا يُفتح أي منفذ Winbox على الإنترنت.
            <br />
            عنوان خادم النفق: <span dir="ltr">{settings.vpnHost}</span> (يمكن تعديله من إعدادات النظام).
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
                <dt>MikroTik API</dt>
                <dd dir="auto">{detail.apiEnabled ? `مفعّل · المنفذ ${detail.apiPort}` : "غير مفعّل"}</dd>
                <dt>SNMP</dt>
                <dd dir="auto">
                  {detail.snmpEnabled
                    ? `مفعّل · ${detail.snmpCommunity || "Community يُولَّد عند الحفظ"}`
                    : "غير مفعّل"}
                </dd>
                <dt>التسجيل على الخادم</dt>
                <dd>
                  <Badge tone={syncLabel(detail).tone}>{syncLabel(detail).label}</Badge>
                  {detail.syncError && <p className="form-error">{detail.syncError}</p>}
                </dd>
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
                    confirmAction(
                      detail.state === "موقوف" ? "قبول السيرفر" : "إيقاف السيرفر",
                      `السيرفر ${detail.name} — سيؤثر الإجراء على النفق واتصال الحسابات.`,
                      () => updateServer(detail.id, { state: detail.state === "موقوف" ? "مقبول" : "موقوف" }),
                    )
                  }
                >
                  {detail.state === "موقوف" ? "قبول السيرفر" : "إيقاف السيرفر"}
                </button>
                <button
                  className="secondary-button small-button"
                  disabled={syncing === detail.id}
                  onClick={() =>
                    confirmAction("مزامنة السيرفر", `إعادة تسجيل ${detail.name} على الخادم بإعداداته الحالية.`, () =>
                      resync(detail),
                    )
                  }
                >
                  <RefreshCcw size={14} />
                  {syncing === detail.id ? "جارٍ المزامنة…" : "إعادة المزامنة مع الخادم"}
                </button>
                <button className="secondary-button small-button danger-button" onClick={() => setRemoving(detail)}>
                  <Trash2 size={14} />
                  حذف السيرفر نهائياً
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
