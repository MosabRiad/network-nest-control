import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowUpLeft,
  Bell,
  ChevronLeft,
  CircleHelp,
  FileChartColumn,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  UserCog,
  Users,
  Wifi,
  X,
  Zap,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { daysLeft, isoToday, managerSummary } from "./rules";
import { useDemo } from "./store";

const nav = [
  { to: "/", label: "الرئيسية", icon: LayoutDashboard },
  { to: "/managers", label: "المدراء", icon: UserCog },
  { to: "/servers", label: "السيرفرات", icon: Server },
  { to: "/subscribers", label: "المشتركون", icon: Users },
  { to: "/plans", label: "الخطط وحدود المشتركين", icon: Layers },
  { to: "/monitor", label: "المراقبة والخدمات", icon: Activity },
  { to: "/reports", label: "التقارير", icon: FileChartColumn },
] as const;

export function DashboardShell({
  children,
  title = "الرئيسية",
}: {
  children: ReactNode;
  title?: string;
}) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { managers, plans, servers } = useDemo();
  const [mobile, setMobile] = useState(false);
  const [notice, setNotice] = useState(false);
  const [help, setHelp] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const today = isoToday();
  const alerts = managers.flatMap((m) => {
    const { status } = managerSummary(m, plans, servers, today);
    const left = daysLeft(m.expiresAt, today);
    if (status.state !== "running") return [{ id: m.id, title: m.network, text: status.reason }];
    if (left <= 7)
      return [{ id: m.id, title: m.network, text: `ينتهي اشتراك ${m.name} خلال ${left} يوم.` }];
    return [];
  });
  const counts: Record<string, number> = {
    "/managers": managers.length,
    "/servers": servers.length,
  };
  const isActive = (to: string) => (to === "/" ? path === "/" : path.startsWith(to));
  return (
    <div className="app-shell" dir="rtl">
      <aside className={`sidebar ${mobile ? "is-open" : ""}`}>
        <div className="brand">
          <Link to="/" className="brand-link" onClick={() => setMobile(false)}>
            <span className="brand-symbol">
              <Wifi size={22} />
            </span>
            <span>
              كرتي اونلاين<span className="brand-en">KARTY ONLINE</span>
            </span>
          </Link>
          <button
            className="mobile-close"
            aria-label="إغلاق القائمة"
            onClick={() => setMobile(false)}
          >
            <X size={18} />
          </button>
        </div>
        <p className="nav-caption">إدارة الريديس</p>
        <nav aria-label="القائمة الرئيسية">
          {nav.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobile(false)}
              className={`nav-item ${isActive(item.to) ? "active" : ""}`}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
              {counts[item.to] !== undefined && <b>{counts[item.to]}</b>}
            </Link>
          ))}
        </nav>
        <div className="sidebar-divider" />
        <p className="nav-caption">المنصة</p>
        <Link
          to="/customers"
          onClick={() => setMobile(false)}
          className={`nav-item ${isActive("/customers") ? "active" : ""}`}
        >
          <ShieldCheck size={19} />
          <span>لوحة صاحب الشبكة</span>
          <ArrowUpLeft size={15} />
        </Link>
        <Link
          to="/settings"
          onClick={() => setMobile(false)}
          className={`nav-item ${isActive("/settings") ? "active" : ""}`}
        >
          <Settings2 size={19} />
          <span>إعدادات النظام</span>
        </Link>
        <button className="nav-item" onClick={() => setHelp(true)}>
          <CircleHelp size={19} />
          <span>المساعدة</span>
        </button>
        <div className="sidebar-bottom">
          <div className="sidebar-account">
            <span className="profile-avatar">إ</span>
            <div>
              <strong>إدارة المنصة</strong>
              <small>عرض تجريبي بدون تسجيل دخول</small>
            </div>
            <Link to="/login" aria-label="تسجيل الخروج">
              <LogOut size={17} />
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
            <span>إدارة الريديس</span>
            <ChevronLeft size={14} />
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <span className="demo-pill">بيانات تجريبية</span>
            <button className="icon-button" aria-label="الإشعارات" onClick={() => setNotice(true)}>
              <Bell size={19} />
              {alerts.length > 0 && <i />}
            </button>
            <span className="header-divider" />
            <span className="profile-avatar small">إ</span>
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
          <span>كرتي اونلاين · إدارة RADIUS وسيرفرات MikroTik</span>
          <span>
            <span className="status-dot" /> جميع البيانات المعروضة تجريبية
          </span>
        </footer>
      </div>
      <Dialog open={notice} onOpenChange={setNotice}>
        <DialogContent dir="rtl">
          <DialogTitle>الإشعارات</DialogTitle>
          <DialogDescription>شبكات تحتاج متابعة حسب البيانات التجريبية الحالية.</DialogDescription>
          {alerts.length === 0 && <p className="help-copy">لا توجد تنبيهات.</p>}
          {alerts.map((a) => (
            <div className="notification" key={a.id}>
              <span className="icon-tile orange">
                <Bell size={19} />
              </span>
              <div>
                <strong>{a.title}</strong>
                <p>{a.text}</p>
              </div>
            </div>
          ))}
        </DialogContent>
      </Dialog>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent dir="rtl">
          <DialogTitle>مرحباً بك في كرتي اونلاين</DialogTitle>
          <DialogDescription>نسخة لمراجعة الشاشات قبل ربطها بخادمك.</DialogDescription>
          <p className="help-copy">
            أضف مديراً من صفحة المدراء، ثم أضف له سيرفراً من صفحة السيرفرات وانسخ سكريبت التفعيل إلى
            Terminal المايكروتيك. الأرقام المعروضة تجريبية، ولا يوجد اتصال فعلي بالراوترات أو بخادم
            FreeRADIUS بعد.
          </p>
          <Link to="/servers" className="primary-button" onClick={() => setHelp(false)}>
            افتح صفحة السيرفرات <ArrowUpLeft size={17} />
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
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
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

export function DemoNote({ children }: { children?: ReactNode }) {
  return (
    <div className="demo-note">
      <Zap size={16} />
      <span>
        {children ?? "بيانات تجريبية — التغييرات هنا للمعاينة فقط ولا تُحفظ بعد تحديث الصفحة."}
      </span>
    </div>
  );
}
