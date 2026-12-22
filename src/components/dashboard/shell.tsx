import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowUpLeft,
  Bell,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  CreditCard,
  FileChartColumn,
  Globe2,
  LayoutDashboard,
  Menu,
  Network,
  Search,
  Settings2,
  ShieldCheck,
  Users,
  Wifi,
  X,
  Zap,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

const nav = [
  { to: "/" as const, label: "نظرة عامة", icon: LayoutDashboard },
  { to: "/networks" as const, label: "الشبكات", icon: Network, count: "24" },
  { to: "/subscribers" as const, label: "المشتركون", icon: Users },
  { to: "/plans" as const, label: "الباقات والاشتراكات", icon: CreditCard },
  { to: "/invoices" as const, label: "الفواتير والمدفوعات", icon: FileChartColumn },
  { to: "/reports" as const, label: "التقارير والإحصائيات", icon: Activity },
];
export function DashboardShell({
  children,
  title = "نظرة عامة",
}: {
  children: ReactNode;
  title?: string;
}) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [mobile, setMobile] = useState(false);
  const [notice, setNotice] = useState(false);
  const [help, setHelp] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <div className="app-shell" dir="rtl">
      <aside className={`sidebar ${mobile ? "is-open" : ""}`}>
        <Link to="/" className="brand">
          <span className="brand-symbol">
            <Wifi size={24} />
          </span>
          <span>
            راديوس<span className="brand-en">RADIUS CLOUD</span>
          </span>
          <button
            className="mobile-close"
            aria-label="إغلاق القائمة"
            onClick={(e) => {
              e.preventDefault();
              setMobile(false);
            }}
          >
            <X size={18} />
          </button>
        </Link>
        <div className="workspace">
          <span className="workspace-icon">
            <Globe2 size={20} />
          </span>
          <div>
            <strong>مساحة الإدارة</strong>
            <small>إدارة منصة راديوس</small>
          </div>
          <ChevronDown size={15} />
        </div>
        <p className="nav-caption">مساحة العمل</p>
        <nav aria-label="القائمة الرئيسية">
          {nav.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobile(false)}
              className={`nav-item ${path === item.to ? "active" : ""}`}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
              {item.count && <b>{item.count}</b>}
            </Link>
          ))}
        </nav>
        <div className="sidebar-divider" />
        <p className="nav-caption">المنصة</p>
        <Link to="/customers" className={`nav-item ${path === "/customers" ? "active" : ""}`}>
          <ShieldCheck size={19} />
          <span>لوحة صاحب الشبكة</span>
          <ArrowUpLeft size={15} />
        </Link>
        <Link to="/settings" className={`nav-item ${path === "/settings" ? "active" : ""}`}>
          <Settings2 size={19} />
          <span>الإعدادات</span>
        </Link>
        <button className="nav-item" onClick={() => setHelp(true)}>
          <CircleHelp size={19} />
          <span>المساعدة والدعم</span>
        </button>
        <div className="sidebar-bottom">
          <div className="cloud-status">
            <span className="status-dot" />
            <span>بيئة العرض التجريبي</span>
            <span className="version">v1.0</span>
          </div>
          <div className="sidebar-account">
            <span className="profile-avatar">م ر</span>
            <div>
              <strong>مدير المنصة</strong>
              <small>مسؤول النظام</small>
            </div>
            <Link to="/settings" aria-label="إعدادات الحساب">
              <ChevronLeft size={17} />
            </Link>
          </div>
        </div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="menu-toggle"
              aria-label="فتح القائمة"
              onClick={() => setMobile(true)}
            >
              <Menu size={21} />
            </button>
            <LayoutDashboard size={17} />
            <span>مساحة الإدارة</span>
            <ChevronLeft size={14} />
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <span className="demo-pill">نسخة تجريبية</span>
            <button className="icon-button" aria-label="الإشعارات" onClick={() => setNotice(true)}>
              <Bell size={19} />
              <i />
            </button>
            <span className="header-divider" />
            <span className="profile-avatar small">م ر</span>
          </div>
        </header>
        <main>
          {ready && (
            <span data-testid="app-ready" className="sr-only">
              جاهز
            </span>
          )}
          {children}
        </main>
        <footer>
          <span>راديوس كلاود · إدارة شبكاتك ببساطة</span>
          <span>
            <span className="status-dot" /> جميع البيانات المعروضة تجريبية
          </span>
        </footer>
      </div>
      <Dialog open={notice} onOpenChange={setNotice}>
        <DialogContent dir="rtl">
          <DialogTitle>الإشعارات</DialogTitle>
          <DialogDescription>تنبيهات نموذجية لتوضيح تجربة الإدارة.</DialogDescription>
          <div className="notification">
            <span className="icon-tile orange">
              <Bell size={19} />
            </span>
            <div>
              <strong>اشتراك شبكة النور ينتهي قريباً</strong>
              <p>متبقي يومان على التجديد · بيانات تجريبية</p>
            </div>
          </div>
          <div className="notification">
            <span className="icon-tile teal">
              <Network size={19} />
            </span>
            <div>
              <strong>انضمت شبكة المدار إلى المنصة</strong>
              <p>تم تفعيل الباقة الأساسية في المثال التجريبي.</p>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent dir="rtl">
          <DialogTitle>مرحباً بك في راديوس كلاود</DialogTitle>
          <DialogDescription>
            هذه نسخة لاستعراض إدارة المنصة وتجربة أصحاب الشبكات.
          </DialogDescription>
          <p className="help-copy">
            يمكنك استعراض الشبكات، البحث عن المشتركين والانتقال إلى لوحة صاحب الشبكة. لا توجد أجهزة
            متصلة أو مدفوعات حقيقية في هذه النسخة.
          </p>
          <Link to="/customers" className="primary-button" onClick={() => setHelp(false)}>
            استعرض لوحة صاحب الشبكة <ArrowUpLeft size={17} />
          </Link>
        </DialogContent>
      </Dialog>
    </div>
  );
}
export function PageHeading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">
          <span /> إدارة أذكى. شبكات أفضل.
        </div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="page-heading-actions">{children}</div>
    </div>
  );
}
export function SearchField({
  value,
  onChange,
  placeholder = "ابحث عن شبكة أو اسم العميل...",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search-field">
      <Search size={17} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
export function Status({ value }: { value: string }) {
  return (
    <span
      className={`status-badge ${value === "موقوفة" || value === "منتهي" ? "danger" : value === "تنتهي قريباً" || value === "غير متصل" ? "warning" : "success"}`}
    >
      <span />
      {value}
    </span>
  );
}
export function Metric({
  label,
  value,
  unit,
  trend,
  icon: Icon,
  tone = "teal",
  down = false,
}: {
  label: string;
  value: string;
  unit?: string;
  trend: string;
  icon: typeof Wifi;
  tone?: string;
  down?: boolean;
}) {
  return (
    <div className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
        <span className={`icon-tile ${tone}`}>
          <Icon size={20} />
        </span>
      </div>
      <div className="metric-value" dir="ltr">
        {value}
        <span>{unit}</span>
      </div>
      <div className="metric-bottom">
        <span className={down ? "text-warning" : "text-success"} dir="ltr">
          {down ? "↘" : "↗"} {trend}
        </span>
        <span>مقارنة بالشهر الماضي</span>
      </div>
    </div>
  );
}
export function DemoNote() {
  return (
    <div className="demo-note">
      <Zap size={16} />
      <span>مساحة تجريبية — التغييرات هنا للمعاينة فقط ولا تُحفظ بعد تحديث الصفحة.</span>
    </div>
  );
}
