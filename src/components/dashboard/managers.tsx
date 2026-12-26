import { confirmAction } from "./confirm-action";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  CalendarDays,
  Plus,
  Power,
  Server,
  UserCheck,
  UserCog,
  Users,
  Wifi,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  addDays,
  daysLeft,
  isoToday,
  managerSummary,
  networkHost,
  normalizeSubdomain,
  subdomainCommand,
  subdomainError,
  usernameError,
  type RadiusState,
} from "./rules";
import { DashboardShell, PageHeading, SearchField } from "./shell";
import { useDemo } from "./store";
import { TableTools } from "./table-tools";
import {
  CopyButton,
  EmptyState,
  FormSelect,
  Kpi,
  Meter,
  RadiusBadge,
  ServerCard,
  Tabs,
} from "./ui";

const FILTERS = ["all", "running", "full", "ending", "stopped"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {
  all: "الكل",
  running: "يعمل",
  full: "بلغ حد المشتركين",
  ending: "ينتهي خلال 7 أيام",
  stopped: "منتهٍ أو موقوف",
};
const inFilter = (filter: Filter, state: RadiusState, left: number) =>
  filter === "all" ||
  (filter === "running" && state === "running") ||
  (filter === "full" && state === "full") ||
  (filter === "ending" && left >= 0 && left <= 7 && state !== "suspended") ||
  (filter === "stopped" && (state === "expired" || state === "suspended"));

const n = (value: number) => value.toLocaleString("en-US");
const limitText = (limit: number | undefined) => (limit && limit > 0 ? n(limit) : "بلا حد");

export function ManagersPage() {
  const { managers, plans, servers, subscribers, settings, session, addManager } = useDemo();
  const today = isoToday();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    username: "",
    network: "",
    subdomain: "",
    planId: "",
    expiresAt: "",
    password: "",
  });
  const [error, setError] = useState("");
  const everyone = managers.map((m) => ({
    manager: m,
    left: daysLeft(m.expiresAt, today),
    ...managerSummary(m, plans, servers, subscribers, today),
  }));
  const rows = everyone.filter(
    ({ manager, status, left }) =>
      inFilter(filter, status.state, left) &&
      `${manager.name} ${manager.username} ${manager.network} ${manager.subdomain}`
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const all = managers.map(
    (m) => managerSummary(m, plans, servers, subscribers, today).status.state,
  );
  const openForm = () => {
    setForm({
      name: "",
      username: "",
      network: "",
      subdomain: "",
      planId: plans[0]?.id ?? "",
      expiresAt: addDays(today, 30),
      password: "",
    });
    setError("");
    setOpen(true);
  };
  return (
    <DashboardShell title="المدراء">
      <PageHeading
        title="المدراء"
        description="حسابات أصحاب الشبكات، تواريخ الانتهاء وحدود كل خطة."
      >
        <button className="primary-button" onClick={openForm}>
          <Plus size={17} />
          إضافة مدير
        </button>
      </PageHeading>
      <div className="kpi-grid">
        <Kpi label="إجمالي المدراء" value={n(managers.length)} icon={UserCog} />
        <Kpi
          label="RADIUS يعمل"
          value={n(all.filter((s) => s === "running" || s === "full").length)}
          icon={Wifi}
          tone="blue"
        />
        <Kpi
          label="بلغوا حد المشتركين"
          value={n(all.filter((s) => s === "full").length)}
          icon={Users}
          tone="orange"
        />
        <Kpi
          label="منتهي أو موقوف"
          value={n(all.filter((s) => s === "expired" || s === "suspended").length)}
          icon={Power}
          tone="pink"
        />
      </div>
      <section className="panel">
        <Tabs
          className="panel-tabs"
          label="تصفية المدراء"
          value={filter}
          onChange={setFilter}
          items={FILTERS.map((f) => ({
            value: f,
            label: FILTER_LABEL[f],
            count: everyone.filter((e) => inFilter(f, e.status.state, e.left)).length,
          }))}
        />
        <div className="table-toolbar">
          <SearchField
            value={q}
            onChange={setQ}
            placeholder="ابحث باسم المدير أو اسم المستخدم أو الشبكة..."
          />
        </div>
        <TableTools name="managers" />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th />
                <th>المدير</th>
                <th>الشبكة</th>
                <th>الخطة</th>
                <th>السيرفرات</th>
                <th>المشتركون النشطون</th>
                <th>تاريخ الانتهاء</th>
                <th>حالة RADIUS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ manager, plan, servers: own, active, status, left }) => {
                const max = plan?.maxActiveSubscribers ?? 0;
                const maxServers = plan?.maxServers ?? 0;
                return (
                  <tr key={manager.id}>
                    <td>
                      <Link
                        to="/managers/$managerId"
                        params={{ managerId: String(manager.id) }}
                        className="text-link"
                      >
                        التفاصيل
                        <ArrowLeft size={14} />
                      </Link>
                    </td>
                    <td>
                      <div className="person-cell">
                        <span className="profile-avatar small">{manager.name.charAt(0)}</span>
                        <div className="owner-cell">
                          <strong>{manager.name}</strong>
                          <small dir="ltr">{manager.username}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="owner-cell">
                        <strong>{manager.network}</strong>
                        <small dir="ltr">{networkHost(manager.subdomain, settings.domain)}</small>
                      </div>
                    </td>
                    <td>
                      <span className="plan-badge">{plan?.name ?? "—"}</span>
                    </td>
                    <td>
                      <div className="limit-cell">
                        <span dir="ltr">
                          {own.length} / {maxServers > 0 ? maxServers : "∞"}
                        </span>
                        {maxServers > 0 && (
                          <Meter
                            value={(own.length / maxServers) * 100}
                            label={`سيرفرات ${manager.network} من حد الخطة`}
                          />
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="limit-cell">
                        <span dir="ltr">
                          {n(active)} / {max > 0 ? n(max) : "∞"}
                        </span>
                        {max > 0 && (
                          <Meter
                            value={(active / max) * 100}
                            label={`استخدام حد ${manager.network}`}
                          />
                        )}
                      </div>
                    </td>
                    <td className="date-cell">
                      <span dir="ltr">{manager.expiresAt}</span>
                      <br />
                      {left < 0 ? `منتهٍ منذ ${-left} يوم` : `باقي ${left} يوم`}
                    </td>
                    <td>
                      <RadiusBadge status={status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length &&
            (managers.length ? (
              <EmptyState icon={UserCog} title="لا يوجد مدراء يطابقون البحث" />
            ) : (
              <EmptyState
                icon={UserCog}
                title="لا يوجد مدراء بعد"
                text="المدير هو صاحب الشبكة: له خطة وتاريخ انتهاء ودومين فرعي يدخل منه إلى لوحة شبكته."
              >
                <button className="primary-button" onClick={openForm}>
                  <Plus size={17} />
                  إضافة مدير
                </button>
              </EmptyState>
            ))}
        </div>
      </section>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl">
          <DialogTitle>إضافة مدير</DialogTitle>
          <DialogDescription>حساب صاحب شبكة بخطة وتاريخ انتهاء.</DialogDescription>
          <form
            className="edit-form"
            onSubmit={(e) => {
              e.preventDefault();
              const username = form.username.trim().toLowerCase();
              const usernameProblem = usernameError(username, managers);
              if (usernameProblem) {
                setError(usernameProblem);
                return;
              }
              const subdomain = normalizeSubdomain(form.subdomain);
              const subdomainProblem = subdomainError(subdomain, managers);
              if (subdomainProblem) {
                setError(subdomainProblem);
                return;
              }
              if (form.expiresAt < today) {
                setError("تاريخ الانتهاء يجب أن يكون اليوم أو بعده.");
                return;
              }
              const { password, ...rest } = form;
              addManager(
                {
                  ...rest,
                  subdomain,
                  name: form.name.trim(),
                  network: form.network.trim(),
                  username,
                },
                password,
              );
              setOpen(false);
            }}
          >
            <div className="form-grid">
              <label>
                اسم المدير
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <label>
                اسم المستخدم
                <input
                  required
                  dir="ltr"
                  pattern="[A-Za-z0-9._\-]{3,32}"
                  title="3 إلى 32 حرفاً إنجليزياً أو رقماً"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </label>
            </div>
            <label>
              اسم الشبكة
              <input
                required
                value={form.network}
                onChange={(e) => setForm({ ...form, network: e.target.value })}
              />
            </label>
            <label>
              الدومين الفرعي لصفحة دخول الشبكة
              <span className="subdomain-field" dir="ltr">
                <input
                  required
                  dir="ltr"
                  placeholder="network-name"
                  aria-label="الدومين الفرعي"
                  value={form.subdomain}
                  onChange={(e) => setForm({ ...form, subdomain: e.target.value })}
                />
                <span>.{settings.domain}</span>
              </span>
            </label>
            <div className="form-grid">
              <FormSelect
                label="الخطة"
                value={form.planId}
                onChange={(planId) => setForm({ ...form, planId })}
                options={plans.map((p) => ({
                  value: p.id,
                  label: `${p.name} — ${limitText(p.maxActiveSubscribers)} مشترك`,
                }))}
              />
              <label>
                تاريخ الانتهاء
                <span className="expiry-part manager-expiry">
                  <CalendarDays size={17} />
                  <input
                    required
                    type="date"
                    lang="en-GB"
                    min={today}
                    value={form.expiresAt}
                    onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                  />
                </span>
              </label>
            </div>
            {session.live && (
              <label>
                كلمة مرور المدير (8 أحرف على الأقل)
                <input
                  required
                  dir="ltr"
                  type="password"
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </label>
            )}
            {error && <p className="form-error">{error}</p>}
            <button className="primary-button" type="submit">
              <Plus size={17} />
              حفظ المدير
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}

export function ManagerDetailPage({ managerId }: { managerId: number }) {
  const {
    managers,
    plans,
    servers,
    subscribers: everyone,
    settings,
    session,
    updateManager,
    setManagerPassword,
  } = useDemo();
  const today = isoToday();
  const manager = managers.find((m) => m.id === managerId);
  const [password, setPassword] = useState("");
  const [passwordSent, setPasswordSent] = useState(false);
  const [label, setLabel] = useState(manager?.subdomain ?? "");
  const [labelError, setLabelError] = useState("");
  const [username, setUsername] = useState(manager?.username ?? "");
  const [usernameNote, setUsernameNote] = useState<{ ok: boolean; text: string } | null>(null);
  if (!manager) {
    return (
      <DashboardShell title="المدراء">
        <section className="panel">
          <EmptyState icon={UserCog} title="هذا المدير غير موجود">
            <Link to="/managers" className="secondary-button">
              العودة إلى المدراء
            </Link>
          </EmptyState>
        </section>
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
  } = managerSummary(manager, plans, servers, everyone, today);
  const left = daysLeft(manager.expiresAt, today);
  const max = plan?.maxActiveSubscribers ?? 0;
  return (
    <DashboardShell title={manager.name}>
      <Link to="/managers" className="back-link">
        <ArrowRight size={14} />
        المدراء
      </Link>
      <PageHeading
        title={manager.name}
        description={`${manager.network} · اسم المستخدم ${manager.username}`}
      >
        <button
          className="secondary-button"
          onClick={() =>
            confirmAction("تمديد اشتراك الشبكة", `إضافة 30 يوماً لاشتراك ${manager.network}.`, () => updateManager(manager.id, {
              expiresAt: addDays(manager.expiresAt < today ? today : manager.expiresAt, 30),
            }))
          }
        >
          <CalendarPlus size={16} />
          تمديد 30 يوماً
        </button>
        <button
          className={manager.suspended ? "primary-button" : "secondary-button danger-button"}
          onClick={() => confirmAction(manager.suspended ? "تشغيل RADIUS الشبكة" : "إيقاف RADIUS الشبكة", `سيؤثر الإجراء على حسابات ${manager.network}.`, () => updateManager(manager.id, { suspended: !manager.suspended }))}
        >
          <Power size={16} />
          {manager.suspended ? "تشغيل RADIUS الشبكة" : "إيقاف RADIUS الشبكة"}
        </button>
      </PageHeading>
      <div className="status-box">
        <RadiusBadge status={status} />
        <div>
          <strong>حالة RADIUS {manager.network}</strong>
          <p>{status.reason}</p>
        </div>
      </div>
      <div className="kpi-grid">
        <Kpi
          label="السيرفرات"
          value={`${own.length} / ${plan && plan.maxServers > 0 ? plan.maxServers : "∞"}`}
          icon={Server}
        />
        <Kpi label="إجمالي المشتركين" value={n(subscribers)} icon={Users} tone="blue" />
        <Kpi
          label="النشطون من الحد"
          value={`${n(active)} / ${max > 0 ? n(max) : "∞"}`}
          icon={UserCheck}
          tone="orange"
        />
        <Kpi label="المتصلون الآن" value={n(online)} icon={Wifi} tone="violet" />
      </div>
      <section className="panel" style={{ padding: 20 }}>
        <div className="form-grid edit-form" style={{ paddingTop: 0 }}>
          <FormSelect
            label="الخطة"
            value={manager.planId}
            onChange={(planId) => updateManager(manager.id, { planId })}
            options={plans.map((p) => ({
              value: p.id,
              label: `${p.name} — ${limitText(p.maxActiveSubscribers)} مشترك`,
            }))}
          />
          <label>
            تاريخ الانتهاء ({left < 0 ? `منتهٍ منذ ${-left} يوم` : `باقي ${left} يوم`})
            <span className="expiry-part manager-expiry">
              <CalendarDays size={17} />
              <input
                type="date"
                lang="en-GB"
                value={manager.expiresAt}
                onChange={(e) =>
                  e.target.value && updateManager(manager.id, { expiresAt: e.target.value })
                }
              />
            </span>
          </label>
        </div>
      </section>
      <h2 className="section-title">اسم مستخدم {manager.name}</h2>
      <section className="panel" style={{ padding: 20 }}>
        <form
          className="edit-form"
          style={{ paddingTop: 0 }}
          onSubmit={(e) => {
            e.preventDefault();
            const next = username.trim().toLowerCase();
            const problem = usernameError(next, managers, manager.id);
            if (problem) {
              setUsernameNote({ ok: false, text: problem });
              return;
            }
            setUsername(next);
            updateManager(manager.id, { username: next });
            setUsernameNote({
              ok: true,
              text: `صار اسم الدخول «${next}». كلمة المرور لم تتغير، والتغيير مسجَّل في سجل العمليات.`,
            });
          }}
        >
          <label>
            اسم المستخدم الذي يدخل به المدير
            <input
              required
              dir="ltr"
              aria-label="اسم مستخدم المدير"
              autoComplete="off"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setUsernameNote(null);
              }}
            />
          </label>
          {usernameNote && (
            <p className={usernameNote.ok ? "form-success" : "form-error"} role="status">
              {usernameNote.text}
            </p>
          )}
          <div className="button-row">
            <button
              className="secondary-button"
              type="submit"
              disabled={username.trim().toLowerCase() === manager.username}
            >
              تغيير اسم المستخدم
            </button>
          </div>
        </form>
      </section>
      <h2 className="section-title">رابط دخول {manager.network}</h2>
      <section className="panel" style={{ padding: 20 }}>
        <form
          className="edit-form"
          style={{ paddingTop: 0 }}
          onSubmit={(e) => {
            e.preventDefault();
            const next = normalizeSubdomain(label);
            const problem = subdomainError(next, managers, manager.id);
            setLabelError(problem ?? "");
            if (problem) return;
            setLabel(next);
            updateManager(manager.id, { subdomain: next });
          }}
        >
          <label>
            الدومين الفرعي
            <span className="subdomain-field" dir="ltr">
              <input
                required
                dir="ltr"
                aria-label="الدومين الفرعي"
                value={label}
                onChange={(e) => {
                  setLabel(e.target.value);
                  setLabelError("");
                }}
              />
              <span>.{settings.domain}</span>
            </span>
          </label>
          {labelError && <p className="form-error">{labelError}</p>}
          <div className="button-row">
            <button
              className="secondary-button"
              type="submit"
              disabled={normalizeSubdomain(label) === manager.subdomain}
            >
              حفظ الدومين الفرعي
            </button>
            <CopyButton
              key={manager.subdomain}
              text={`https://${networkHost(manager.subdomain, settings.domain)}`}
              label="نسخ رابط الدخول"
            />
          </div>
        </form>
        <div className="info-box" style={{ marginTop: 16 }}>
          صفحة دخول هذه الشبكة:{" "}
          <strong dir="ltr" data-testid="network-url">
            https://{networkHost(manager.subdomain, settings.domain)}
          </strong>
          <br />
          لتفعيل هذا العنوان وشهادته على الخادم، نفّذ هذا الأمر في طرفية الخادم مرة واحدة:
          <pre className="script-box" style={{ marginTop: 10 }} data-testid="subdomain-command">
            {subdomainCommand(manager.subdomain)}
          </pre>
        </div>
      </section>
      {session.live && (
        <>
          <h2 className="section-title">كلمة مرور {manager.name}</h2>
          <section className="panel" style={{ padding: 20 }}>
            <form
              className="edit-form"
              style={{ paddingTop: 0 }}
              onSubmit={(e) => {
                e.preventDefault();
                setManagerPassword(manager.id, password);
                setPassword("");
                setPasswordSent(true);
              }}
            >
              <label>
                كلمة مرور جديدة (8 أحرف على الأقل)
                <input
                  required
                  dir="ltr"
                  type="password"
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setPasswordSent(false);
                  }}
                />
              </label>
              <div className="button-row">
                <button className="secondary-button" type="submit">
                  تغيير كلمة المرور
                </button>
              </div>
              {passwordSent && <p className="form-success">أُرسلت كلمة المرور الجديدة للحفظ.</p>}
            </form>
          </section>
        </>
      )}
      <h2 className="section-title">سيرفرات {manager.network} — كل سيرفر ببياناته</h2>
      {own.length === 0 && (
        <div className="info-box">
          لا يوجد سيرفر لهذا المدير بعد. أضف سيرفراً من{" "}
          <Link to="/servers" className="text-link">
            صفحة السيرفرات
          </Link>
          .
        </div>
      )}
      <div className="server-grid">
        {own.map((s) => (
          <ServerCard key={s.id} server={s} />
        ))}
      </div>
    </DashboardShell>
  );
}
