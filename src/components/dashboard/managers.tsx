import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Plus,
  Power,
  Server,
  UserCheck,
  UserCog,
  Users,
  Wifi,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { addDays, daysLeft, isoToday, managerSummary } from "./rules";
import { DashboardShell, DemoNote, PageHeading, SearchField } from "./shell";
import { useDemo } from "./store";
import { FormSelect, Kpi, Meter, RadiusBadge, ServerCard } from "./ui";

const n = (value: number) => value.toLocaleString("en-US");
const limitText = (limit: number | undefined) => (limit && limit > 0 ? n(limit) : "بلا حد");

export function ManagersPage() {
  const { managers, plans, servers, addManager } = useDemo();
  const today = isoToday();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    username: "",
    network: "",
    planId: "",
    expiresAt: "",
  });
  const [error, setError] = useState("");
  const rows = managers
    .map((m) => ({ manager: m, ...managerSummary(m, plans, servers, today) }))
    .filter(({ manager }) =>
      `${manager.name} ${manager.username} ${manager.network}`
        .toLowerCase()
        .includes(q.toLowerCase()),
    );
  const all = managers.map((m) => managerSummary(m, plans, servers, today).status.state);
  const openForm = () => {
    setForm({
      name: "",
      username: "",
      network: "",
      planId: plans[0]?.id ?? "",
      expiresAt: addDays(today, 30),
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
      <DemoNote />
      <div className="kpi-grid">
        <Kpi label="إجمالي المدراء" value={n(managers.length)} icon={UserCog} />
        <Kpi
          label="ريديس يعمل"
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
        <div className="table-toolbar">
          <SearchField value={q} onChange={setQ} placeholder="ابحث باسم المدير أو الشبكة..." />
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>المدير</th>
                <th>الشبكة</th>
                <th>الخطة</th>
                <th>السيرفرات</th>
                <th>المشتركون النشطون</th>
                <th>تاريخ الانتهاء</th>
                <th>حالة الريديس</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ manager, plan, servers: own, active, status }) => {
                const left = daysLeft(manager.expiresAt, today);
                const max = plan?.maxActiveSubscribers ?? 0;
                return (
                  <tr key={manager.id}>
                    <td>
                      <div className="owner-cell">
                        <strong>{manager.name}</strong>
                        <small>{manager.username}</small>
                      </div>
                    </td>
                    <td>{manager.network}</td>
                    <td>
                      <span className="plan-badge">{plan?.name ?? "—"}</span>
                    </td>
                    <td dir="ltr">
                      {own.length} / {plan && plan.maxServers > 0 ? plan.maxServers : "∞"}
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
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <div className="empty-state">لا يوجد مدراء يطابقون البحث.</div>}
        </div>
      </section>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl">
          <DialogTitle>إضافة مدير</DialogTitle>
          <DialogDescription>
            حساب صاحب شبكة بخطة وتاريخ انتهاء. إضافة تجريبية لا تُحفظ.
          </DialogDescription>
          <form
            className="edit-form"
            onSubmit={(e) => {
              e.preventDefault();
              const username = form.username.trim().toLowerCase();
              if (managers.some((m) => m.username === username)) {
                setError("اسم المستخدم مستخدم لمدير آخر.");
                return;
              }
              if (form.expiresAt < today) {
                setError("تاريخ الانتهاء يجب أن يكون اليوم أو بعده.");
                return;
              }
              addManager({
                ...form,
                name: form.name.trim(),
                network: form.network.trim(),
                username,
              });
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
                <input
                  required
                  type="date"
                  min={today}
                  value={form.expiresAt}
                  onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                />
              </label>
            </div>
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
  const { managers, plans, servers, updateManager } = useDemo();
  const today = isoToday();
  const manager = managers.find((m) => m.id === managerId);
  if (!manager) {
    return (
      <DashboardShell title="المدراء">
        <div className="empty-state">
          <p>هذا المدير غير موجود. البيانات التجريبية تعود لأصلها بعد تحديث الصفحة.</p>
          <Link to="/managers" className="text-link" style={{ marginTop: 14 }}>
            العودة إلى المدراء
          </Link>
        </div>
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
  } = managerSummary(manager, plans, servers, today);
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
            updateManager(manager.id, {
              expiresAt: addDays(manager.expiresAt < today ? today : manager.expiresAt, 30),
            })
          }
        >
          <CalendarPlus size={16} />
          تمديد 30 يوماً
        </button>
        <button
          className={manager.suspended ? "primary-button" : "secondary-button danger-button"}
          onClick={() => updateManager(manager.id, { suspended: !manager.suspended })}
        >
          <Power size={16} />
          {manager.suspended ? "تشغيل ريديس الشبكة" : "إيقاف ريديس الشبكة"}
        </button>
      </PageHeading>
      <div className="status-box">
        <RadiusBadge status={status} />
        <div>
          <strong>حالة ريديس {manager.network}</strong>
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
            <input
              type="date"
              value={manager.expiresAt}
              onChange={(e) =>
                e.target.value && updateManager(manager.id, { expiresAt: e.target.value })
              }
            />
          </label>
        </div>
      </section>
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
