import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  DatabaseBackup,
  History,
  ArrowUpLeft,
  Bell,
  ChevronLeft,
  CircleHelp,
  FileChartColumn,
  Gauge,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Ticket,
  UserCog,
  Users,
  Wifi,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { bootQuery } from "@/lib/boot";
import { signOut } from "@/lib/platform.functions";
import { daysLeft, isoToday, managerSummary } from "./rules";
import { useDemo } from "./store";

const nav = [
  { to: "/dashboard", label: "الرئيسية", icon: LayoutDashboard },
  { to: "/managers", label: "المدراء", icon: UserCog },
  { to: "/servers", label: "السيرفرات", icon: Server },
  { to: "/subscribers", label: "المشتركون", icon: Users },
  { to: "/cards", label: "الكروت", icon: Ticket },
  { to: "/designs", label: "التصميمات", icon: Palette },
  { to: "/packages", label: "باقات المشتركين", icon: Gauge },
  { to: "/plans", label: "الخطط وحدود المشتركين", icon: Layers },
  { to: "/monitor", label: "المراقبة والخدمات", icon: Activity },
  { to: "/reports", label: "التقارير", icon: FileChartColumn },
  { to: "/backup", label: "النسخ الاحتياطي والاستيراد", icon: DatabaseBackup },
  { to: "/log", label: "سجل العمليات", icon: History },
] as const;

/** What a network's own manager sees: his panel, his subscribers and his packages. */
const ownerNav = [
  { to: "/customers", label: "لوحة الشبكة", icon: ShieldCheck },
  { to: "/subscribers", label: "المشتركون", icon: Users },
  { to: "/cards", label: "الكروت", icon: Ticket },
  { to: "/designs", label: "التصميمات", icon: Palette },
  { to: "/packages", label: "الباقات", icon: Gauge },
  { to: "/nas", label: "سيرفرات NAS", icon: Server },
] as const;

export function DashboardShell({
  children,
  title = "الرئيسية",
}: {
  children: ReactNode;
  title?: string;
}) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const {
    managers,
    can,
    plans,
    servers,
    subscribers,
    cards,
    settings,
    session,
    saveError,
    clearSaveError,
  } = useDemo();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const sendSignOut = useServerFn(signOut);
  // A manager, or anyone on a network's own address, gets that network's panel only.
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const account = ownerView
    ? { name: managers[0]?.name ?? "صاحب الشبكة", role: managers[0]?.network ?? "لوحة الشبكة" }
    : { name: "إدارة المنصة", role: session.user?.username ?? "مدير النظام" };
  const leave = async () => {
    if (session.live) {
      await sendSignOut();
      await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
      await router.invalidate();
    }
    await navigate({ to: "/login" });
  };
  const [mobile, setMobile] = useState(false);
  const [notice, setNotice] = useState(false);
  const [help, setHelp] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const today = isoToday();
  const alerts = managers.flatMap((m) => {
    const { status } = managerSummary(m, plans, servers, subscribers, today);
    const left = daysLeft(m.expiresAt, today);
    if (status.state !== "running") return [{ id: m.id, title: m.network, text: status.reason }];
    if (left <= 7)
      return [{ id: m.id, title: m.network, text: `ينتهي اشتراك ${m.name} خلال ${left} يوم.` }];
    return [];
  });
  const counts: Record<string, number> = ownerView
    ? { "/subscribers": subscribers.length, "/cards": cards.length, "/nas": servers.length }
    : { "/managers": managers.length, "/servers": servers.length };
  const isActive = (to: string) => path.startsWith(to);
  const home = ownerView ? "/customers" : "/dashboard";
  return (
    <div className="app-shell" dir="rtl">
      <aside className={`sidebar ${mobile ? "is-open" : ""}`}>
        <div className="brand">
          <Link to={home} className="brand-link" onClick={() => setMobile(false)}>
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
        <p className="nav-caption">{ownerView ? "شبكتي" : "إدارة الريديس"}</p>
        <nav aria-label="القائمة الرئيسية">
          {(ownerView
            ? ownerNav.filter((item) => {
                const permission =
                  item.to === "/nas" ? "nas" : item.to === "/designs" ? "designs" : null;
                return !permission || can(permission);
              })
            : nav
          ).map((item) => (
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
        {!ownerView && (
          <>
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
          </>
        )}
        <div className="sidebar-bottom">
          <div className="sidebar-account">
            <span className="profile-avatar">{account.name.charAt(0)}</span>
            <div>
              <strong>{account.name}</strong>
              <small>{account.role}</small>
            </div>
            <button
              className="logout-button"
              aria-label="تسجيل الخروج"
              onClick={() => void leave()}
            >
              <LogOut size={17} />
            </button>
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
            <span>{ownerView ? "شبكتي" : "إدارة الريديس"}</span>
            <ChevronLeft size={14} />
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <button className="icon-button" aria-label="الإشعارات" onClick={() => setNotice(true)}>
              <Bell size={19} />
              {alerts.length > 0 && <i />}
            </button>
            <span className="header-divider" />
            <span className="profile-avatar small">{account.name.charAt(0)}</span>
          </div>
        </header>
        <main>
          {ready && (
            <span data-testid="app-ready" className="sr-only">
              جاهز
            </span>
          )}
          {saveError && (
            <div className="save-error" role="alert">
              <span>{saveError}</span>
              <button className="text-link" onClick={clearSaveError}>
                إخفاء
              </button>
            </div>
          )}
          {children}
        </main>
        <footer>
          <span>كرتي اونلاين · إدارة RADIUS وسيرفرات MikroTik</span>
          <span>
            <span className="status-dot" /> <span dir="ltr">{settings.domain}</span> ·{" "}
            <span dir="ltr">{settings.vpsIp}</span>
          </span>
        </footer>
      </div>
      <Dialog open={notice} onOpenChange={setNotice}>
        <DialogContent dir="rtl">
          <DialogTitle>الإشعارات</DialogTitle>
          <DialogDescription>الشبكات التي تحتاج متابعة حالياً.</DialogDescription>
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
          <DialogDescription>دليل البدء السريع لإدارة السيرفرات والمدراء.</DialogDescription>
          <p className="help-copy">
            أضف مديراً من صفحة المدراء، ثم أضف له سيرفراً من صفحة السيرفرات وانسخ سكريبت التفعيل إلى
            Terminal المايكروتيك لربطه بخادم النفق (<span dir="ltr">{settings.vpnHost}</span>).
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
