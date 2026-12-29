import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  DatabaseBackup,
  Eraser,
  History,
  ArrowUpLeft,
  Bell,
  BellRing,
  CircleCheck,
  TriangleAlert,
  BadgeCheck,
  ChevronDown,
  ChevronLeft,
  SlidersHorizontal,
  CircleHelp,
  FileChartColumn,
  Gauge,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Palette,
  RadioTower,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  ScanSearch,
  Ticket,
  UserCog,
  Users,
  Wifi,
  X,
  type LucideIcon,
  ChartNoAxesColumn,
  Waypoints,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { bootQuery } from "@/lib/boot";
import { signOut } from "@/lib/platform.functions";
import { daysLeft, idleExpired, isoToday, licenseNotice, managerSummary, type PlanPermission } from "./rules";
import { BrandMark, BrandName, BrandSpinner } from "./brand";
import { useDemo } from "./store";
import { ActionConfirmation } from "./confirm-action";
import { DoneCard } from "./ui";

/** Browser keys: when the account was last active, and why the panel signed it out. */
export const ACTIVITY_KEY = "karty-activity";
export const SIGNED_OUT_KEY = "karty-signed-out";

type PlainPath =
  | "/managers"
  | "/servers"
  | "/designs"
  | "/card-check"
  | "/card-stats"
  | "/forwards"
  | "/packages"
  | "/plans"
  | "/monitor"
  | "/reports"
  | "/backup"
  | "/log"
  | "/customers"
  | "/license"
  | "/activity"
  | "/cleaner"
  | "/nas";
type NavItem = {
  label: string;
  icon: LucideIcon;
  count?: number;
  permission?: PlanPermission;
  /** Pages opened from under this entry; the entry itself then only opens and closes them. */
  children?: NavItem[];
} & (
  | { to: PlainPath }
  | { to: "/subscribers" | "/cards"; tab?: "overview" | "online" }
  | { to: "/settings"; tab?: "backup" }
);
type NavGroup = { caption: string; hint: string; items: NavItem[] };

/**
 * The router marks a link active by its path alone, so two entries sharing one path
 * (the subscribers and those online, the cards and those online) both lit up.
 */
const SAME_PAGE = { exact: true, includeSearch: true };

export function DashboardShell({ children, title = "الرئيسية" }: { children: ReactNode; title?: string }) {
  const navigating = useRouterState({ select: (s) => s.isLoading });
  const path = useRouterState({ select: (s) => s.location.pathname });
  const openTab = useRouterState({
    select: (s) => {
      const tab = (s.location.search as Record<string, unknown>)["tab"];
      return typeof tab === "string" ? tab : "";
    },
  });
  const { managers, can, plans, servers, subscribers, cards, settings, session, saveError, clearSaveError } = useDemo();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const sendSignOut = useServerFn(signOut);
  // A manager, or anyone on a network's own address, gets that network's panel only.
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const account = ownerView
    ? { name: managers[0]?.name ?? "صاحب الشبكة", role: managers[0]?.network ?? "لوحة الشبكة" }
    : { name: "إدارة المنصة", role: session.user?.username ?? "مدير النظام" };
  const live = session.live;
  const leave = useCallback(
    async (idle: boolean) => {
      localStorage.removeItem(ACTIVITY_KEY);
      if (idle) sessionStorage.setItem(SIGNED_OUT_KEY, "idle");
      if (live) {
        await sendSignOut();
        await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
        await router.invalidate();
      }
      await navigate({ to: "/login" });
    },
    [live, sendSignOut, queryClient, router, navigate],
  );
  // The account stays signed in across reloads; an hour without any activity signs it out.
  useEffect(() => {
    const saved = Number(localStorage.getItem(ACTIVITY_KEY));
    if (saved > 0 && idleExpired(saved, Date.now())) {
      void leave(true);
      return;
    }
    let last = Date.now();
    localStorage.setItem(ACTIVITY_KEY, String(last));
    const mark = () => {
      const now = Date.now();
      if (now - last < 5000) return;
      last = now;
      localStorage.setItem(ACTIVITY_KEY, String(now));
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const name of events) window.addEventListener(name, mark, { passive: true });
    const check = setInterval(() => {
      // Another open tab of the panel counts as activity too.
      const seen = Number(localStorage.getItem(ACTIVITY_KEY)) || last;
      if (idleExpired(seen, Date.now())) void leave(true);
    }, 20_000);
    return () => {
      for (const name of events) window.removeEventListener(name, mark);
      clearInterval(check);
    };
  }, [leave]);
  const expired = session.expired;
  useEffect(() => {
    if (expired) void leave(true);
  }, [expired, leave]);
  const [mobile, setMobile] = useState(false);
  // The settings entry opens by itself on its own pages; a click overrides that.
  const [branch, setBranch] = useState<boolean | null>(null);
  const [notice, setNotice] = useState(false);
  const [help, setHelp] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const today = isoToday();
  type Alert = { id: number; title: string; text: string; tone: "danger" | "warning"; tag: string };
  // Judged once per change of the records, not on every draw of the page.
  const alerts = useMemo(
    () =>
      managers.flatMap((m): Alert[] => {
        const { status } = managerSummary(m, plans, servers, subscribers, today);
        const left = daysLeft(m.expiresAt, today);
        if (status.state !== "running") {
          return [{ id: m.id, title: m.network, text: status.reason, tone: "danger", tag: status.label }];
        }
        const own = ownerView ? licenseNotice(left) : left <= 7 ? `ينتهي اشتراك ${m.name} خلال ${left} يوم.` : null;
        return own ? [{ id: m.id, title: m.network, text: own, tone: "warning", tag: "قريب الانتهاء" }] : [];
      }),
    [managers, plans, servers, subscribers, today, ownerView],
  );
  const home = ownerView ? "/customers" : "/dashboard";
  const groups: NavGroup[] = [
    {
      caption: "المشتركون",
      hint: "حسابات Hotspot و PPPoE ",
      items: [
        { to: "/subscribers", label: "قائمة المشتركين", icon: Users },
        {
          to: "/subscribers",
          tab: "online",
          label: "المتصلون الآن",
          icon: Wifi,
        },
        { to: "/packages", label: "الباقات", icon: Gauge },
      ],
    },
    {
      caption: "البطاقات اليومية",
      hint: "كروت دخول مؤقتة تُولَّد على دفعات",
      items: [
        { to: "/cards", label: "البطاقات", icon: Ticket },
        {
          to: "/cards",
          tab: "online",
          label: "متصلو الكروت",
          icon: RadioTower,
        },
        { to: "/card-stats", label: "إحصائيات البطاقات", icon: ChartNoAxesColumn },
        { to: "/card-check", label: "فحص البطاقة", icon: ScanSearch },
        { to: "/designs", label: "التصميمات", icon: Palette, permission: "designs" },
      ],
    },
    ...(ownerView
      ? [
          {
            caption: "الشبكة",
            hint: "السيرفرات المربوطة بشبكتك",
            items: [
              {
                to: "/nas" as const,
                label: "سيرفرات NAS",
                icon: Server,
                count: servers.length,
                permission: "nas" as const,
              },
              { to: "/activity" as const, label: "سجل النشاط", icon: History },
              { to: "/license" as const, label: "الترخيص", icon: BadgeCheck },
              {
                to: "/settings" as const,
                label: "إعدادات النظام",
                icon: Settings2,
                children: [
                  { to: "/settings" as const, label: "سياسات الشبكة", icon: SlidersHorizontal },
                  {
                    to: "/settings" as const,
                    tab: "backup" as const,
                    label: "النسخ الاحتياطي",
                    icon: DatabaseBackup,
                  },
                ],
              },
            ],
          },
        ]
      : [
          {
            caption: "الشبكات والسيرفرات",
            hint: "أصحاب الشبكات وراوتراتهم وخططهم",
            items: [
              { to: "/managers" as const, label: "المدراء", icon: UserCog, count: managers.length },
              { to: "/servers" as const, label: "السيرفرات", icon: Server, count: servers.length },
              { to: "/forwards" as const, label: "توجيه البورتات", icon: Waypoints },
              { to: "/plans" as const, label: "الخطط والحدود", icon: Layers },
              { to: "/customers" as const, label: "لوحة صاحب الشبكة", icon: ShieldCheck },
            ],
          },
          {
            caption: "المتابعة",
            hint: "حالة الخادم والتقارير والسجل",
            items: [
              { to: "/monitor" as const, label: "المراقبة والخدمات", icon: Activity },
              { to: "/reports" as const, label: "التقارير", icon: FileChartColumn },
              { to: "/log" as const, label: "سجل العمليات", icon: History },
            ],
          },
          {
            caption: "المنصة",
            hint: "النسخ الاحتياطي والإعدادات",
            items: [
              { to: "/backup" as const, label: "النسخ والاستيراد", icon: DatabaseBackup },
              { to: "/cleaner" as const, label: "منظف الجداول", icon: Eraser },
              { to: "/settings" as const, label: "إعدادات النظام", icon: Settings2 },
            ],
          },
        ]),
  ];
  const isActive = (item: NavItem) => {
    // Adding or editing a subscriber belongs to the subscribers list.
    const at = path === "/subscriber" ? "/subscribers" : path;
    if (!at.startsWith(item.to)) return false;
    if (item.to === "/settings") return (item.tab ?? "") === (openTab === "backup" ? "backup" : "");
    if (item.to !== "/subscribers" && item.to !== "/cards") return true;
    const special = openTab === "overview" || openTab === "online" ? openTab : "";
    return (item.tab ?? "") === (item.to === "/cards" && openTab === "overview" ? "" : special);
  };
  const close = () => setMobile(false);
  const inner = (item: NavItem) => (
    <>
      <item.icon size={19} />
      <span>{item.label}</span>
      {item.count !== undefined && <b dir="ltr">{item.count.toLocaleString("en-US")}</b>}
    </>
  );
  const link = (item: NavItem) => {
    const className = `nav-item ${isActive(item) ? "active" : ""}`;
    const key = `${item.to}:${"tab" in item ? (item.tab ?? "") : ""}`;
    if (item.children) {
      const open = branch ?? path.startsWith(item.to);
      return (
        <div className="nav-branch" key={`${key}:branch`}>
          <button
            type="button"
            className={`nav-item nav-parent ${open ? "is-open" : ""}`}
            aria-expanded={open}
            onClick={() => setBranch(!open)}
          >
            {inner(item)}
            <ChevronDown className="nav-arrow" size={16} />
          </button>
          {open && <div className="nav-children">{item.children.map(link)}</div>}
        </div>
      );
    }
    if (item.to === "/settings") {
      return (
        <Link
          key={key}
          preload="intent"
          to="/settings"
          search={item.tab ? { tab: item.tab } : {}}
          activeOptions={SAME_PAGE}
          onClick={close}
          className={className}
        >
          {inner(item)}
        </Link>
      );
    }
    if (item.to === "/subscribers" || item.to === "/cards") {
      return (
        <Link
          key={key}
          preload="intent"
          to={item.to}
          search={item.tab ? { tab: item.tab } : {}}
          activeOptions={SAME_PAGE}
          onClick={close}
          className={className}
        >
          {inner(item)}
        </Link>
      );
    }
    return (
      <Link key={key} to={item.to} preload="intent" onClick={close} className={className}>
        {inner(item)}
      </Link>
    );
  };
  return (
    <div className={`app-shell${path === "/dashboard" || path === "/customers" ? " home-dashboard" : ""}`} dir="rtl">
      <aside className={`sidebar ${mobile ? "is-open" : ""}`}>
        <div className="brand">
          <Link to={home} className="brand-link" onClick={close}>
            <BrandMark size={42} />
            <BrandName height={40} />
          </Link>
          <button className="mobile-close" aria-label="إغلاق القائمة" onClick={close}>
            <X size={18} />
          </button>
        </div>
        <nav aria-label="القائمة الرئيسية">
          <Link to={home} onClick={close} className={`nav-home ${path.startsWith(home) ? "active" : ""}`}>
            <span className="nav-home-icon">
              <LayoutGrid size={20} />
            </span>
            <span>
              <strong>لوحة التحكم</strong>
              <small>{ownerView ? "ملخّص شبكتك الآن" : "ملخّص المنصة الآن"}</small>
            </span>
          </Link>
          {groups.map((group) => {
            const items = group.items.filter((item) => !item.permission || can(item.permission));
            if (items.length === 0) return null;
            return (
              <section className="nav-group" key={group.caption} aria-label={group.caption}>
                <p className="nav-caption">
                  {group.caption}
                  <small>{group.hint}</small>
                </p>
                {items.map(link)}
              </section>
            );
          })}
          {!ownerView && (
            <button className="nav-item nav-help" onClick={() => setHelp(true)}>
              <CircleHelp size={19} />
              <span>المساعدة</span>
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-account">
            <span className="profile-avatar">{account.name.charAt(0)}</span>
            <div>
              <strong>{account.name}</strong>
              <small>{account.role}</small>
            </div>
            <button className="logout-button" aria-label="تسجيل الخروج" onClick={() => void leave(false)}>
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-area">
        {navigating && (
          <div className="page-loader" role="status" aria-label="جارٍ فتح الصفحة">
            <BrandSpinner size={34} />
            <span className="sr-only">جارٍ فتح الصفحة</span>
          </div>
        )}
        <header className="topbar">
          <div className="breadcrumb">
            <button className="menu-toggle" aria-label="فتح القائمة" onClick={() => setMobile(true)}>
              <Menu size={21} />
            </button>
            <LayoutDashboard size={17} />
            <span>{ownerView ? "شبكتي" : "إدارة RADIUS"}</span>
            <ChevronLeft size={14} />
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <button className="icon-button" aria-label="الإشعارات" onClick={() => setNotice(true)}>
              <Bell size={19} />
              {alerts.length > 0 && (
                <b className="bell-count" dir="ltr">
                  {alerts.length}
                </b>
              )}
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
          <span className="footer-credit">تم التطوير بواسطة (كرتي اونلاين) © 2027</span>
        </footer>
      </div>
      <nav className="mobile-tabs" aria-label="تنقل سريع">
        <Link to={home} className={path.startsWith(home) ? "active" : ""}>
          <LayoutGrid size={20} />
          الرئيسية
        </Link>
        <Link
          to="/subscribers"
          search={{}}
          activeOptions={SAME_PAGE}
          className={path.startsWith("/subscriber") && openTab !== "online" ? "active" : ""}
        >
          <Users size={20} />
          المشتركون
        </Link>
        <Link to="/cards" search={{}} className={path.startsWith("/cards") ? "active" : ""}>
          <Ticket size={20} />
          الكروت
        </Link>
        <Link
          to="/subscribers"
          search={{ tab: "online" }}
          activeOptions={SAME_PAGE}
          className={path.startsWith("/subscribers") && openTab === "online" ? "active" : ""}
        >
          <Wifi size={20} />
          المتصلون
        </Link>
        <button type="button" onClick={() => setMobile(true)}>
          <Menu size={20} />
          المزيد
        </button>
      </nav>
      <DoneCard />
      <ActionConfirmation />
      <Dialog open={notice} onOpenChange={setNotice}>
        <DialogContent dir="rtl" className="notice-dialog">
          <DialogTitle>الإشعارات</DialogTitle>
          <DialogDescription>
            {alerts.length > 0
              ? `${alerts.length.toLocaleString("en-US")} إشعار يحتاج متابعتك الآن.`
              : "لا شيء يحتاج متابعتك الآن."}
          </DialogDescription>
          {alerts.length === 0 ? (
            <div className="notice-empty">
              <span>
                <CircleCheck size={28} />
              </span>
              <strong>كل شيء يعمل بشكل طبيعي</strong>
              <p>يظهر هنا أي توقف أو اشتراك يقترب من نهايته فور حدوثه.</p>
            </div>
          ) : (
            <ul className="notice-list">
              {alerts.map((a) => (
                <li className={`notice-item ${a.tone}`} key={a.id}>
                  <span className="notice-icon">
                    {a.tone === "danger" ? <TriangleAlert size={19} /> : <BellRing size={19} />}
                  </span>
                  <div>
                    <strong dir="auto">{a.title}</strong>
                    <p>{a.text}</p>
                  </div>
                  <small>{a.tag}</small>
                </li>
              ))}
            </ul>
          )}
          <div className="button-row">
            {!ownerView && alerts.length > 0 && (
              <Link to="/managers" className="primary-button" onClick={() => setNotice(false)}>
                فتح المدراء
              </Link>
            )}
            <button className="secondary-button" onClick={() => setNotice(false)}>
              إغلاق
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent dir="rtl">
          <DialogTitle>مرحباً بك في كرتي اونلاين</DialogTitle>
          <DialogDescription>دليل البدء السريع لإدارة السيرفرات والمدراء.</DialogDescription>
          <p className="help-copy">
            أضف مديراً من صفحة المدراء، ثم أضف له سيرفراً من صفحة السيرفرات وانسخ سكريبت التفعيل إلى Terminal
            المايكروتيك لربطه بخادم النفق (<span dir="ltr">{settings.vpnHost}</span>).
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
