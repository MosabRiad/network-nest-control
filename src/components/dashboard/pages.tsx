import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowLeft,
  Check,
  CircleDollarSign,
  Gauge,
  Network,
  Radio,
  Router,
  ShieldCheck,
  Users,
  Wifi,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DashboardShell, DemoNote, Metric, PageHeading, SearchField, Status } from "./shell";
import { NetworkTable } from "./network-table";
import { subscribers } from "./data";
import { RevenueChart } from "./overview";
export function NetworksPage() {
  return (
    <DashboardShell title="الشبكات">
      <PageHeading
        title="الشبكات"
        description="أدِر أصحاب الشبكات، وتابع اشتراكاتهم وحالة خدماتهم."
      />
      <DemoNote />
      <div className="metrics-grid three">
        <Metric label="إجمالي الشبكات" value="24" trend="12.5%" icon={Network} />
        <Metric label="شبكات نشطة" value="21" trend="4.8%" icon={Radio} tone="blue" />
        <Metric label="مشتركو الشبكات" value="12,846" trend="8.2%" icon={Users} tone="violet" />
      </div>
      <NetworkTable full />
    </DashboardShell>
  );
}
export function SubscriberTable() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [detail, setDetail] = useState<(typeof subscribers)[number] | null>(null);
  const filtered = subscribers.filter(
    (s) =>
      (s.name + " " + s.username).toLowerCase().includes(q.toLowerCase()) &&
      (status === "all" || s.status === status),
  );
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>مشتركو شبكة الأفق</h2>
          <p>عينة من المشتركين والجلسات في الشبكة التجريبية</p>
        </div>
        <span className="count-badge">5 مشتركين</span>
      </div>
      <div className="table-toolbar">
        <SearchField value={q} onChange={setQ} placeholder="ابحث عن مشترك أو اسم المستخدم..." />
        <Select value={status} onValueChange={setStatus} dir="rtl">
          <SelectTrigger className="filter-select" aria-label="حالة المشترك">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">جميع الحالات</SelectItem>
            <SelectItem value="متصل">متصل</SelectItem>
            <SelectItem value="غير متصل">غير متصل</SelectItem>
            <SelectItem value="منتهي">منتهي</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>المشترك</th>
              <th>عنوان IP</th>
              <th>الباقة</th>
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
                <td>
                  <span dir="ltr">{s.ip}</span>
                </td>
                <td>
                  <span dir="ltr" className="plan-badge">
                    {s.plan}
                  </span>
                </td>
                <td>
                  <Status value={s.status} />
                </td>
                <td>
                  <span dir="ltr">{s.usage}</span>
                </td>
                <td className="date-cell">{s.expiry}</td>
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
        {!filtered.length && <div className="empty-state">لا يوجد مشتركون يطابقون البحث.</div>}
      </div>
      <div className="table-footer">عرض {filtered.length} من 5 مشتركين تجريبيين</div>
      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>{detail?.name}</DialogTitle>
          <DialogDescription>تفاصيل الاشتراك التجريبي</DialogDescription>
          {detail && (
            <dl className="detail-grid">
              <dt>اسم المستخدم</dt>
              <dd>{detail.username}</dd>
              <dt>عنوان IP</dt>
              <dd dir="ltr">{detail.ip}</dd>
              <dt>سرعة الباقة</dt>
              <dd dir="ltr">{detail.plan}</dd>
              <dt>الاستهلاك</dt>
              <dd dir="ltr">{detail.usage}</dd>
              <dt>حالة الجلسة</dt>
              <dd>
                <Status value={detail.status} />
              </dd>
              <dt>انتهاء الاشتراك</dt>
              <dd>{detail.expiry}</dd>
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
        description="تفاصيل المشتركين، باقات الإنترنت وحالة الاتصال."
      />
      <DemoNote />
      <SubscriberTable />
    </DashboardShell>
  );
}
export function CustomerPage() {
  return (
    <DashboardShell title="لوحة صاحب الشبكة">
      <PageHeading
        title="أهلاً أحمد، شبكتك بين يديك"
        description="شبكة الأفق · لوحة تجريبية لصاحب الشبكة"
      >
        <Link to="/" className="secondary-button">
          <ShieldCheck size={17} />
          العودة إلى الإدارة
        </Link>
      </PageHeading>
      <DemoNote />
      <div className="owner-banner">
        <div>
          <span className="banner-label">
            <span />
            شبكة الأفق
          </span>
          <h2>رؤية واضحة لكل اتصال.</h2>
          <p>تابع مشتركيك، استهلاك الشبكة وأجهزة الوصول من لوحة واحدة.</p>
        </div>
        <Router size={68} strokeWidth={1} />
      </div>
      <div className="metrics-grid">
        <Metric label="إجمالي المشتركين" value="1,248" trend="8.2%" icon={Users} />
        <Metric label="المتصلون الآن" value="986" trend="6.4%" icon={Wifi} tone="blue" />
        <Metric
          label="استهلاك اليوم"
          value="428.6"
          unit="GB"
          trend="12.1%"
          icon={Activity}
          tone="violet"
        />
        <Metric
          label="إيرادات الشهر"
          value="2,450"
          unit="$"
          trend="9.5%"
          icon={CircleDollarSign}
          tone="orange"
        />
      </div>
      <div className="customer-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>أجهزة الوصول</h2>
              <p>أجهزة نموذجية — غير متصلة فعلياً</p>
            </div>
            <Router size={20} />
          </div>
          {[
            {
              name: "راوتر الأفق الرئيسي",
              ip: "192.168.1.1",
              type: "MikroTik CCR2004",
              count: 642,
            },
            { name: "راوتر الفرع الثاني", ip: "192.168.2.1", type: "MikroTik RB4011", count: 344 },
          ].map((r) => (
            <div className="router-row" key={r.ip}>
              <span className="icon-tile teal">
                <Router size={22} />
              </span>
              <div>
                <strong>{r.name}</strong>
                <small dir="ltr">
                  {r.type} · {r.ip}
                </small>
              </div>
              <Status value="نشطة" />
              <span>{r.count} جلسة</span>
            </div>
          ))}
        </section>
        <section className="panel owner-plan">
          <span className="icon-tile violet">
            <ShieldCheck size={22} />
          </span>
          <h2>الباقة الاحترافية</h2>
          <p>اشتراك شبكة الأفق الحالي</p>
          <div className="usage-line">
            <span>المشتركون</span>
            <strong dir="ltr">1,248 / 2,000</strong>
          </div>
          <div className="usage-track">
            <i />
          </div>
          <small>التجديد القادم: 28 ديسمبر 2026</small>
          <Link to="/plans" className="text-link">
            تفاصيل الباقات
            <ArrowLeft size={15} />
          </Link>
        </section>
      </div>
      <SubscriberTable />
    </DashboardShell>
  );
}
export function PlansPage() {
  const [selected, setSelected] = useState("");
  return (
    <DashboardShell title="الباقات والاشتراكات">
      <PageHeading title="الباقات والاشتراكات" description="باقات واضحة تناسب نمو شبكات عملائك." />
      <DemoNote />
      <div className="pricing-grid">
        {[
          { name: "أساسية", price: "29", count: "حتى 500 مشترك", devices: "جهازا وصول", tone: "" },
          {
            name: "احترافية",
            price: "59",
            count: "حتى 2,000 مشترك",
            devices: "5 أجهزة وصول",
            tone: "featured",
          },
          {
            name: "أعمال",
            price: "119",
            count: "حتى 10,000 مشترك",
            devices: "20 جهاز وصول",
            tone: "",
          },
        ].map((p) => (
          <section className={`panel pricing-card ${p.tone}`} key={p.name}>
            {p.tone && <span className="recommended">لنمو شبكتك</span>}
            <span className="icon-tile teal">
              <Network size={24} />
            </span>
            <h2>{p.name}</h2>
            <p>باقة تجريبية لعرض الاشتراكات</p>
            <div className="price" dir="ltr">
              ${p.price}
              <span>/ شهرياً</span>
            </div>
            <ul>
              {[p.count, p.devices, "إدارة المشتركين والباقات", "تقارير الاستهلاك والفواتير"].map(
                (f) => (
                  <li key={f}>
                    <Check size={17} />
                    {f}
                  </li>
                ),
              )}
            </ul>
            <button
              className={p.tone ? "primary-button" : "secondary-button"}
              onClick={() => setSelected(p.name)}
            >
              معاينة الباقة
            </button>
          </section>
        ))}
      </div>
      <div className="demo-note">الأسعار وحدود الباقات أمثلة مقترحة وليست أسعاراً معتمدة.</div>
      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected("")}>
        <DialogContent dir="rtl">
          <DialogTitle>باقة {selected}</DialogTitle>
          <DialogDescription>
            معاينة فقط — لا يتم تغيير أي اشتراك أو تحصيل أي مبلغ.
          </DialogDescription>
          <p>سيُتاح الاشتراك والتجديد بعد اعتماد الأسعار وربط الخدمة وحسابات العملاء.</p>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
export function InvoicesPage() {
  const [detail, setDetail] = useState("");
  return (
    <DashboardShell title="الفواتير والمدفوعات">
      <PageHeading
        title="الفواتير والمدفوعات"
        description="تابع التحصيل، والفواتير المستحقة واشتراكات العملاء."
      />
      <DemoNote />
      <div className="metrics-grid three">
        <Metric
          label="إيرادات الشهر"
          value="4,850"
          unit="$"
          trend="18.6%"
          icon={CircleDollarSign}
        />
        <Metric label="الفواتير المدفوعة" value="21" trend="12.5%" icon={Check} tone="blue" />
        <Metric
          label="المبالغ المستحقة"
          value="177"
          unit="$"
          trend="4.2%"
          icon={Activity}
          tone="orange"
          down
        />
      </div>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>فواتير الاشتراكات</h2>
            <p>فواتير تجريبية — لا تمثل مدفوعات حقيقية</p>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>رقم الفاتورة</th>
                <th>الشبكة</th>
                <th>الباقة</th>
                <th>المبلغ</th>
                <th>الحالة</th>
                <th>الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {[
                {
                  id: "INV-0024",
                  name: "شبكة الأفق",
                  plan: "احترافية",
                  amount: 59,
                  status: "مدفوعة",
                },
                { id: "INV-0023", name: "فايبر نت", plan: "أعمال", amount: 119, status: "مدفوعة" },
                {
                  id: "INV-0022",
                  name: "شبكة النور",
                  plan: "أساسية",
                  amount: 29,
                  status: "مستحقة",
                },
              ].map((i) => (
                <tr key={i.id}>
                  <td>{i.id}</td>
                  <td>
                    <strong>{i.name}</strong>
                  </td>
                  <td>{i.plan}</td>
                  <td dir="ltr">${i.amount}.00</td>
                  <td>
                    <span
                      className={`status-badge ${i.status === "مدفوعة" ? "success" : "warning"}`}
                    >
                      <span />
                      {i.status}
                    </span>
                  </td>
                  <td>
                    <button
                      className="text-link"
                      onClick={() => setDetail(`${i.id} · ${i.name} · $${i.amount}.00`)}
                    >
                      عرض الفاتورة
                      <ArrowLeft size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail("")}>
        <DialogContent dir="rtl">
          <DialogTitle>تفاصيل الفاتورة</DialogTitle>
          <DialogDescription>فاتورة نموذجية لا تصلح كإيصال دفع.</DialogDescription>
          <div className="invoice-preview">
            <Network size={30} />
            <h2>راديوس كلاود</h2>
            <strong>{detail}</strong>
            <p>اشتراك شهري · ديسمبر 2026</p>
            <small>لا توجد عملية دفع حقيقية مرتبطة بهذه الفاتورة.</small>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
export function ReportsPage() {
  return (
    <DashboardShell title="التقارير والإحصائيات">
      <PageHeading
        title="التقارير والإحصائيات"
        description="رؤية أشمل لأداء المنصة ونمو الشبكات والاشتراكات."
      />
      <DemoNote />
      <div className="metrics-grid three">
        <Metric label="نمو الإيرادات" value="18.6" unit="%" trend="6.2%" icon={CircleDollarSign} />
        <Metric
          label="معدل الاشتراكات النشطة"
          value="87.5"
          unit="%"
          trend="4.8%"
          icon={Activity}
          tone="blue"
        />
        <Metric label="مشتركون جدد هذا الشهر" value="974" trend="8.2%" icon={Users} tone="violet" />
      </div>
      <RevenueChart />
      <section className="panel report-summary">
        <h2>ملخص أداء المنصة</h2>
        <p>
          تُظهر البيانات النموذجية ارتفاعاً في الإيرادات الشهرية ونمو أعداد المشتركين. تحتاج شبكتان
          إلى متابعة التجديد، وشبكة واحدة موقوفة.
        </p>
        <Link to="/networks" className="text-link">
          استعرض حالة الشبكات
          <ArrowLeft size={16} />
        </Link>
      </section>
    </DashboardShell>
  );
}
export function SettingsPage() {
  const [saved, setSaved] = useState(false);
  return (
    <DashboardShell title="الإعدادات">
      <PageHeading title="إعدادات المنصة" description="خصص مساحة عملك ومعلومات حساب الإدارة." />
      <DemoNote />
      <section className="panel settings-panel">
        <div className="panel-header">
          <div>
            <h2>معلومات المنصة</h2>
            <p>إعدادات نموذجية للمعاينة فقط</p>
          </div>
          <ShieldCheck size={23} />
        </div>
        <form
          className="edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            setSaved(true);
          }}
        >
          <label>
            اسم المنصة
            <input defaultValue="راديوس كلاود" required onChange={() => setSaved(false)} />
          </label>
          <label>
            اسم المسؤول
            <input defaultValue="مدير المنصة" required onChange={() => setSaved(false)} />
          </label>
          <label>
            البريد الإلكتروني
            <input
              defaultValue="admin@example.com"
              type="email"
              required
              dir="ltr"
              onChange={() => setSaved(false)}
            />
          </label>
          <label>
            اللغة<div className="readonly-field">العربية — من اليمين إلى اليسار</div>
          </label>
          <button className="primary-button" type="submit">
            <Check size={17} />
            معاينة حفظ الإعدادات
          </button>
          {saved && (
            <p className="form-success" role="status">
              تم تأكيد المعاينة. لا تُحفظ هذه الإعدادات بعد تحديث الصفحة.
            </p>
          )}
        </form>
      </section>
    </DashboardShell>
  );
}
