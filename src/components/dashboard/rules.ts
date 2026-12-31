// Pure business rules for the platform. No React, no browser state: the same
// functions can run on the VPS API later.

export type Plan = {
  id: string;
  name: string;
  /** 0 means unlimited. */
  maxActiveSubscribers: number;
  /** 0 means unlimited. */
  maxServers: number;
  /** At the limit, current subscribers keep working and new ones are refused. */
  blockNewAtLimit: boolean;
  /** What the network's own manager may do in his panel; a missing key means allowed. */
  permissions?: Partial<Record<PlanPermission, boolean>>;
};

export const PLAN_PERMISSIONS = ["disconnect", "cards", "deleteAccounts", "packages", "designs", "nas"] as const;
export type PlanPermission = (typeof PLAN_PERMISSIONS)[number];

export const PERMISSION_LABEL: Record<PlanPermission, { name: string; detail: string }> = {
  disconnect: { name: "فصل المتصلين", detail: "طرد جلسة مشترك أو كرت فوراً من الراوتر." },
  cards: { name: "توليد الكروت وتنزيلها", detail: "دفعات الكروت وملفات PDF و Excel والطباعة." },
  deleteAccounts: { name: "حذف المشتركين والكروت", detail: "بدونها يستطيع الإيقاف فقط." },
  packages: { name: "تعديل الباقات", detail: "إضافة باقة أو تغيير سرعتها ووقتها وسعرها." },
  designs: { name: "تصميمات الكروت", detail: "إنشاء تصميمات الكروت وتعديلها." },
  nas: { name: "عرض سيرفرات NAS", detail: "قائمة راوترات الشبكة وحالة اتصالها." },
};

/** The administration may do everything; a manager what his network's plan allows. */
export function planAllows(
  user: Pick<SessionUser, "role"> | null,
  plan: Pick<Plan, "permissions"> | undefined,
  permission: PlanPermission,
): boolean {
  if (user?.role !== "manager") return true;
  return plan?.permissions?.[permission] !== false;
}

export const NOT_IN_PLAN = "هذه الميزة غير متاحة في خطة شبكتك. تواصل مع إدارة المنصة لترقيتها.";

/** Arabic reason a manager's sign-in name cannot be used, or null. */
export function usernameError(
  username: string,
  managers: Pick<Manager, "id" | "username">[],
  selfId?: number,
): string | null {
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return "اسم المستخدم من 3 إلى 32 حرفاً إنجليزياً صغيراً أو رقماً، ويُسمح بـ . _ - فقط.";
  }
  if (managers.some((m) => m.username === username && m.id !== selfId)) {
    return "اسم المستخدم مستخدم لمدير آخر.";
  }
  return null;
}

export type Manager = {
  id: number;
  name: string;
  username: string;
  network: string;
  /** First label of the network's own login address, e.g. "riyadh" for riyadh.karty.tech. */
  subdomain: string;
  planId: string;
  /** ISO date, YYYY-MM-DD. The account works through this day. */
  expiresAt: string;
  suspended: boolean;
  /** Network-wide idle disconnect in minutes, 0 disables it. */
  idleMinutes?: number;
  /** Hour of the day (0-23, the platform's clock) every subscription ends at, null to leave ends as they are. */
  endHour?: number | null;
  /** Days after a card's validity ended that the card is deleted, 0 keeps it. */
  cardDeleteDays?: number;
  /** Days after the last login of a card whose connection time is used up that it is deleted, 0 keeps it. */
  cardQuotaDeleteDays?: number;
  /** Clear an account's session and first-login history when it is deleted; on unless turned off. */
  purgeHistory?: boolean;
  /** The network's licence number: drawn once, never changes. */
  licenseNo?: string;
  /** Day the network's account was opened (YYYY-MM-DD). */
  createdAt?: string;
};

/** What a network's owner decides for all of his accounts. */
export type NetworkSettings = Required<
  Pick<Manager, "idleMinutes" | "endHour" | "cardDeleteDays" | "cardQuotaDeleteDays" | "purgeHistory">
>;

export const MAX_CARD_DELETE_DAYS = 365;
/** What the owner's form offers while the network has no period yet; ended cards must not pile up. */
export const DEFAULT_CARD_DELETE_DAYS = 3;

/** An editable daily sequence; only this network's names are passed by the form. */
export function nextBatchName(day: string, names: string[]): string {
  const prefix = `M${day.slice(8, 10)}${day.slice(5, 7)}-`;
  let sequence = 0;
  for (const name of names) {
    if (!name.startsWith(prefix)) continue;
    const suffix = name.slice(prefix.length);
    if (/^\d+$/.test(suffix)) sequence = Math.max(sequence, Number(suffix));
  }
  return `${prefix}${sequence + 1}`;
}

export const networkSettingsOf = (manager: Manager | undefined): NetworkSettings => ({
  idleMinutes: manager?.idleMinutes ?? 0,
  endHour: manager?.endHour ?? null,
  cardDeleteDays: manager?.cardDeleteDays || DEFAULT_CARD_DELETE_DAYS,
  cardQuotaDeleteDays: manager?.cardQuotaDeleteDays || DEFAULT_CARD_DELETE_DAYS,
  purgeHistory: manager?.purgeHistory ?? true,
});

export function networkSettingsError(s: NetworkSettings): string | null {
  const whole = (value: number, max: number) => Number.isInteger(value) && value >= 0 && value <= max;
  if (!whole(s.idleMinutes, 1440)) return "مدة عدم الاستخدام من 0 إلى 1440 دقيقة.";
  if (s.endHour !== null && !whole(s.endHour, 23)) return "ساعة انتهاء الاشتراك من 0 إلى 23.";
  const days = (value: number) => whole(value, MAX_CARD_DELETE_DAYS) && value >= 1;
  if (!days(s.cardDeleteDays) || !days(s.cardQuotaDeleteDays)) {
    return `مدة حذف الكروت من 1 إلى ${MAX_CARD_DELETE_DAYS} يوماً.`;
  }
  return null;
}

/**
 * Cards to delete now: `cardDeleteDays` after the validity ended, or `cardQuotaDeleteDays`
 * after the last login of a card whose connection time is used up.
 */
export function cardsToDelete(
  cards: Pick<Subscriber, "id" | "batchId" | "expiresAt" | "timeUp" | "lastLoginAt">[],
  settings: Pick<NetworkSettings, "cardDeleteDays" | "cardQuotaDeleteDays">,
  nowMs: number,
): number[] {
  const DAY_MS = 86_400_000;
  return cards
    .filter((card) => {
      if (card.batchId === null) return false;
      const ended = settings.cardDeleteDays > 0 && expiryMs(card.expiresAt) + settings.cardDeleteDays * DAY_MS <= nowMs;
      const spent =
        settings.cardQuotaDeleteDays > 0 &&
        card.timeUp === true &&
        Boolean(card.lastLoginAt) &&
        Date.parse(`${card.lastLoginAt}Z`) + settings.cardQuotaDeleteDays * DAY_MS <= nowMs;
      return ended || spent;
    })
    .map((card) => card.id);
}

/** Labels the platform itself uses; a network can never take one. */
export const RESERVED_SUBDOMAINS = ["www", "vpn", "api", "admin", "app", "panel", "mail", "radius", "ns1", "ns2"];

export const normalizeSubdomain = (value: string) => value.trim().toLowerCase();

/** Arabic reason the label cannot be used, or null when it is free and valid. */
export function subdomainError(
  label: string,
  managers: Pick<Manager, "id" | "subdomain">[],
  selfId?: number,
): string | null {
  if (!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(label)) {
    return "الدومين الفرعي من 3 إلى 32 حرفاً إنجليزياً صغيراً أو رقماً أو شرطة (-)، ولا يبدأ أو ينتهي بشرطة.";
  }
  if (RESERVED_SUBDOMAINS.includes(label)) {
    return `الاسم «${label}» محجوز للمنصة، اختر اسماً آخر.`;
  }
  if (managers.some((m) => m.subdomain === label && m.id !== selfId)) {
    return "هذا الدومين الفرعي مستخدم لشبكة أخرى.";
  }
  return null;
}

export const networkHost = (label: string, domain: string) => `${label}.${domain}`;

/**
 * The network label a request host points at, or null for the platform's own
 * addresses (the main domain, www, vpn...) and for hosts outside the domain.
 */
export function subdomainFromHost(host: string, domain: string): string | null {
  const name = (host.split(":")[0] ?? "").toLowerCase();
  const suffix = `.${domain.toLowerCase()}`;
  if (!name.endsWith(suffix)) return null;
  const label = name.slice(0, -suffix.length);
  if (!label || label.includes(".") || RESERVED_SUBDOMAINS.includes(label)) return null;
  return label;
}

/** The label of the administration's own login address: admin.karty.tech. */
export const ADMIN_LABEL = "admin";

/**
 * True on the administration's address. A local address counts too, so the site can be
 * opened on the server itself; the public main domain never does.
 */
export function isAdminHost(host: string, domain: string): boolean {
  const name = (host.split(":")[0] ?? "").toLowerCase();
  return name === `${ADMIN_LABEL}.${domain.toLowerCase()}` || name === "localhost" || name === "127.0.0.1";
}

/** Run on the VPS so Caddy serves the network's address with its own certificate. */
export const subdomainCommand = (label: string) => `sudo karty-add-subdomain ${label}`;

/** The signed-in account. A manager belongs to one network and its address. */
export type SessionUser =
  { role: "admin"; username: string } | { role: "manager"; username: string; managerId: number; subdomain: string };

export type AppPath = "/" | "/login" | "/dashboard" | "/customers";

/** Pages only the administration opens, besides the ones a manager shares. */
export const ADMIN_PATHS = ["/backup", "/log", "/cleaner", "/forwards"] as const;

const PUBLIC_PATHS = ["/", "/login", "/usage"];
/** Pages of a network's own panel. */
const MANAGER_PATHS = [
  "/customers",
  "/subscribers",
  "/packages",
  "/cards",
  "/nas",
  "/settings",
  "/designs",
  "/card-check",
  "/card-stats",
  "/print",
  "/subscriber",
  "/activity",
  "/license",
];

/**
 * Where a visitor is sent instead of `path`, or null when the page may open.
 * `guarded` is true when accounts are checked against platform_db.
 */
export function accessRedirect(visit: {
  guarded: boolean;
  user: SessionUser | null;
  label: string | null;
  /** True on the administration's own address (admin.karty.tech). */
  admin: boolean;
  path: string;
}): AppPath | null {
  const path = visit.path.length > 1 ? visit.path.replace(/\/+$/, "") : visit.path;
  const home: AppPath | null = !visit.user ? null : visit.user.role === "admin" ? "/dashboard" : "/customers";
  // A network's or the administration's address never shows the platform's home page.
  if (path === "/") return visit.label || visit.admin ? (home ?? "/login") : null;
  if (!visit.guarded) return null;
  // The main domain is public: the introduction and the usage page, no sign-in at all.
  if (!visit.label && !visit.admin) return path === "/usage" ? null : "/";
  if (path === "/login") return home;
  if (PUBLIC_PATHS.includes(path)) return null;
  if (!visit.user) return "/login";
  // A manager sees his own network's panel and nothing of the administration.
  if (visit.user.role === "manager" && !MANAGER_PATHS.includes(path)) return "/customers";
  return null;
}

export type RouterOs = "v6" | "v7";
export type Tunnel = "l2tp" | "sstp";
export type ServerState = "مقبول" | "بانتظار الربط" | "موقوف";

export type Server = {
  id: number;
  name: string;
  ip: string;
  managerId: number;
  routeros: RouterOs;
  tunnel: Tunnel;
  model: string;
  subscribers: number;
  activeSubscribers: number;
  online: number;
  apiConnected: boolean;
  state: ServerState;
  /** Milliseconds, null when the router does not answer. */
  ping: number | null;
  /** Percent. */
  loss: number;
  createdBy: string;
  cpu: number;
  ram: number;
  disk: number;
  /** Mbps. */
  rx: number;
  tx: number;
  apiPort: number;
  /** The script creates the limited API account the platform reads the router with. */
  apiEnabled: boolean;
  /** The script opens SNMP for the platform only; "" until a community is drawn. */
  snmpEnabled: boolean;
  snmpCommunity: string;
  /** The VPS holds this router's tunnel account and RADIUS secret. */
  synced: boolean;
  /** Arabic reason the last registration on the VPS failed, "" when it worked. */
  syncError: string;
};

/** The record left by a router that was deleted for good; its address is free again. */
export type DeletedServer = {
  id: number;
  name: string;
  ip: string;
  managerName: string;
  deletedBy: string;
  /** ISO day. */
  deletedAt: string;
};

/** "full": RADIUS runs for current subscribers but refuses new ones. */
export type RadiusState = "running" | "full" | "expired" | "suspended";

export type RadiusStatus = { state: RadiusState; label: string; reason: string };

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function isoToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return new Date(toMs(iso) + days * DAY).toISOString().slice(0, 10);
}

export function daysLeft(expiresAt: string, today: string): number {
  return Math.round((toMs(expiresAt) - toMs(today)) / DAY);
}

/** Shown in a network's panel only when fewer than 10 days are left of its licence. */
export function licenseNotice(left: number): string | null {
  if (left < 0 || left >= 10) return null;
  if (left === 0) return "ينتهي الترخيص الخاص بك اليوم";
  const span = left === 1 ? "يوم واحد" : left === 2 ? "يومان" : `${left} أيام`;
  return `متبقي ${span} لانتهاء الترخيص الخاص بك`;
}

// ---------------------------------------------------------------------------
// Durations (a package's time and validity) and the exact moment an account ends.

export type DurationUnit = "minute" | "hour" | "day" | "month";
export const DURATION_UNITS: DurationUnit[] = ["minute", "hour", "day", "month"];
/** A month is always 30 days. */
export const UNIT_MINUTES: Record<DurationUnit, number> = {
  minute: 1,
  hour: 60,
  day: 1440,
  month: 43_200,
};
export const UNIT_LABEL: Record<DurationUnit, string> = {
  minute: "دقيقة",
  hour: "ساعة",
  day: "يوم",
  month: "شهر",
};

/** 90 -> 90 minutes, 120 -> 2 hours, 43200 -> 1 month: the largest unit that divides evenly. */
export function splitDuration(minutes: number): { value: number; unit: DurationUnit } {
  for (const unit of ["month", "day", "hour"] as const) {
    if (minutes > 0 && minutes % UNIT_MINUTES[unit] === 0) {
      return { value: minutes / UNIT_MINUTES[unit], unit };
    }
  }
  return { value: minutes, unit: "minute" };
}

/** "30 دقيقة", "5 ساعة", "7 يوم", "1 شهر". */
export function durationLabel(minutes: number): string {
  const { value, unit } = splitDuration(minutes);
  return `${value.toLocaleString("en-US")} ${UNIT_LABEL[unit]}`;
}

/** Readable connection time, in days once it reaches one, without rounding away seconds. */
export function connectionTimeLabel(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const days = Math.floor(whole / 86_400);
  const hours = Math.floor((whole % 86_400) / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  return (
    [
      days ? `${days} يوم` : "",
      hours ? `${hours} ساعة` : "",
      minutes ? `${minutes} دقيقة` : "",
      rest ? `${rest} ثانية` : "",
    ]
      .filter(Boolean)
      .join(" و") || "0 دقيقة"
  );
}

/**
 * Seconds until an account stops: what is left of its validity or of its connection time,
 * whichever ends first. Extra time never outlasts the validity.
 */
export function accountLeft(
  sub: Pick<Subscriber, "expiresAt" | "usedSeconds"> & Partial<Pick<Subscriber, "firstUse" | "startedAt">>,
  pkg: Pick<Package, "timeMinutes" | "validMinutes"> | undefined,
  now: string,
): number {
  const validity =
    pendingValidity(sub, pkg) ?? Math.max(0, Math.floor((expiryMs(sub.expiresAt) - stampMs(now)) / 1000));
  const time = timeLeft(pkg, sub.usedSeconds);
  return time === null ? validity : Math.min(time, validity);
}

/** "6 يوم و3 ساعة", "2 ساعة و10 دقيقة", "4 دقيقة و30 ثانية" or "انتهى": the two largest parts. */
export function leftLabel(seconds: number): string {
  const whole = Math.floor(seconds);
  if (whole <= 0) return "انتهى";
  const parts: [number, string][] = [
    [Math.floor(whole / 86_400), "يوم"],
    [Math.floor((whole % 86_400) / 3600), "ساعة"],
    [Math.floor((whole % 3600) / 60), "دقيقة"],
    [whole % 60, "ثانية"],
  ];
  const first = parts.findIndex(([value]) => value > 0);
  return parts
    .slice(first, first + 2)
    .filter(([value]) => value > 0)
    .map(([value, unit]) => `${value.toLocaleString("en-US")} ${unit}`)
    .join(" و");
}

/** "3:05:00" for a count of seconds, hours first. */
export function clockLabel(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(whole / 3600)}:${two(Math.floor((whole % 3600) / 60))}:${two(whole % 60)}`;
}

const EXPIRY = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/;
/**
 * An end is a day ("2027-01-10", works through that day), a minute ("2027-01-10T14:30") or a
 * second ("2027-01-10T14:30:45"), UTC.
 */
export const isExpiry = (value: string) => EXPIRY.test(value) && Number.isFinite(expiryMs(value));

/** The current minute, UTC: "2026-12-23T11:51". */
export function isoNow(now: Date = new Date()): string {
  return now.toISOString().slice(0, 16);
}

/** The instant an account stops working. */
export function expiryMs(expiresAt: string): number {
  return expiresAt.length === 10 ? toMs(expiresAt) + DAY : stampMs(expiresAt);
}

/** The instant a day, minute or second stamp names; a day is its first moment. */
const stampMs = (stamp: string) =>
  stamp.length === 10 ? toMs(stamp) : Date.parse(stamp.length === 16 ? `${stamp}:00Z` : `${stamp}Z`);

/** The current second, UTC: "2026-12-23T11:51:07". */
export function isoSecond(now: Date = new Date()): string {
  return now.toISOString().slice(0, 19);
}

/** When a validity of `validMinutes` that began at `startedAt` ends, to the second. */
export function activatedExpiry(startedAt: string, validMinutes: number): string {
  return new Date(stampMs(startedAt) + validMinutes * 60_000).toISOString().slice(0, 19);
}

/** Package validity runs from the actual first login, including time spent offline. */
export function packageActivation(validMinutes: number, firstLogin: string | null, networkEnd: string) {
  const end = firstLogin ? activatedExpiry(firstLogin, validMinutes) : networkEnd;
  return {
    firstUse: true,
    startedAt: firstLogin,
    expiresAt: expiryMs(end) < expiryMs(networkEnd) ? end : networkEnd,
  };
}

/**
 * Seconds of validity that wait for the account's first login, null when the validity
 * already runs (a fixed end, or a card that was used).
 */
export function pendingValidity(
  sub: Partial<Pick<Subscriber, "firstUse" | "startedAt">>,
  pkg: Partial<Pick<Package, "validMinutes">> | undefined,
): number | null {
  if (!sub.firstUse || sub.startedAt || !pkg?.validMinutes) return null;
  return pkg.validMinutes * 60;
}

/** `now` is a minute (exact) or a day (then an account lasts through its last day). */
export function isExpired(expiresAt: string, now: string): boolean {
  if (now.length === 10) return new Date(expiryMs(expiresAt) - 1).toISOString().slice(0, 10) < now;
  return expiryMs(expiresAt) <= stampMs(now);
}

/** The minute `minutes` after `from`. */
export function addMinutes(from: string, minutes: number): string {
  return new Date(stampMs(from) + minutes * 60_000).toISOString().slice(0, 16);
}

/** Seconds of connection time left, null when the package has no time limit. */
export function timeLeft(pkg: Pick<Package, "timeMinutes"> | undefined, usedSeconds: number): number | null {
  if (!pkg || pkg.timeMinutes === 0) return null;
  return Math.max(0, pkg.timeMinutes * 60 - usedSeconds);
}

/**
 * Decides whether one network's RADIUS runs. Each manager is judged alone, so
 * a stopped network never affects another one.
 */
export function radiusStatus(
  manager: Manager,
  plan: Plan | undefined,
  activeSubscribers: number,
  today: string,
): RadiusStatus {
  if (manager.suspended) {
    return {
      state: "suspended",
      label: "موقوف من الإدارة",
      reason: "أوقفت الإدارة RADIUS هذه الشبكة يدوياً.",
    };
  }
  if (manager.expiresAt < today) {
    return {
      state: "expired",
      label: "متوقف — انتهى الاشتراك",
      reason: `انتهى اشتراك المدير بتاريخ ${manager.expiresAt}.`,
    };
  }
  if (plan && !canAddSubscriber(plan, activeSubscribers)) {
    return {
      state: "full",
      label: "يعمل — لا يقبل مشتركين جدد",
      reason: `وصل عدد المتصلين الآن إلى ${activeSubscribers} من ${plan.maxActiveSubscribers} في خطة «${plan.name}». المشتركون الحاليون يكملون، ولا يُقبل مشترك جديد حتى ترقية الخطة أو نقص عدد المتصلين.`,
    };
  }
  return { state: "running", label: "يعمل", reason: "RADIUS هذه الشبكة يعمل بشكل طبيعي." };
}

/**
 * New subscribers are refused once a network reaches its plan limit. The limit counts the
 * accounts connected now, not the accounts that exist.
 */
export function canAddSubscriber(plan: Plan | undefined, activeSubscribers: number): boolean {
  if (!plan || !plan.blockNewAtLimit || plan.maxActiveSubscribers === 0) return true;
  return activeSubscribers < plan.maxActiveSubscribers;
}

export function managerSummary(
  manager: Manager,
  plans: Plan[],
  servers: Server[],
  subscribers: Subscriber[],
  today: string,
) {
  const plan = plans.find((p) => p.id === manager.planId);
  const stats = subscriberStats(
    subscribers.filter((s) => s.managerId === manager.id),
    today,
  );
  return {
    plan,
    servers: servers.filter((s) => s.managerId === manager.id),
    subscribers: stats.total,
    /** What the plan's limit counts: accounts connected now. */
    active: stats.online,
    /** Accounts that may connect: neither ended nor stopped. */
    working: stats.active,
    online: stats.online,
    status: radiusStatus(manager, plan, stats.online, today),
  };
}

export function canAddServer(
  manager: Pick<Manager, "id">,
  plan: Plan | undefined,
  servers: Pick<Server, "managerId">[],
): boolean {
  if (!plan || plan.maxServers === 0) return true;
  return servers.filter((s) => s.managerId === manager.id).length < plan.maxServers;
}

/**
 * Arabic reason a new server is refused, or null when it may be added. The plan's
 * limit guards against slips; the administration may pass it knowingly (`overLimit`).
 */
export function serverLimitError(
  manager: Pick<Manager, "id" | "name">,
  plan: Plan | undefined,
  servers: Pick<Server, "managerId">[],
  overLimit: boolean,
): string | null {
  if (overLimit || canAddServer(manager, plan, servers)) return null;
  return `وصل ${manager.name} إلى الحد الأقصى للسيرفرات في خطته (${plan?.maxServers ?? 0}).`;
}

/** What a new router starts with besides its name and address. */
export const NEW_SERVER = {
  subscribers: 0,
  activeSubscribers: 0,
  online: 0,
  apiConnected: false,
  ping: null,
  loss: 100,
  cpu: 0,
  ram: 0,
  disk: 0,
  rx: 0,
  tx: 0,
  synced: false,
  syncError: "",
} as const;

/** "متزامن" only when the VPS confirmed the router's account; never assumed. */
export function syncLabel(server: Pick<Server, "synced" | "syncError">): {
  tone: "success" | "warning" | "danger";
  label: string;
} {
  if (server.synced) return { tone: "success", label: "متزامن مع الخادم" };
  if (server.syncError) return { tone: "danger", label: "فشلت المزامنة" };
  return { tone: "warning", label: "بانتظار المزامنة" };
}

/**
 * Why the VPS refused to register or remove a router, in Arabic, from what its helper
 * command printed. An unknown refusal is shown as the server wrote it.
 */
export function routerSyncReason(output: string): string {
  const text = output.trim();
  const known: [RegExp, string][] = [
    [
      /password is required|not allowed to execute|command not found|No such file|ENOENT/i,
      "أمر المزامنة غير مثبّت على الخادم. نفّذ sudo bash deploy/install.sh ثم أعد المزامنة.",
    ],
    [/router is disabled/i, "السيرفر موقوف. شغّله أولاً ثم أعد المزامنة."],
    [/already belongs to another router/i, "حساب النفق مستخدم لراوتر آخر. ولّد مفاتيح جديدة ثم أعد المزامنة."],
    [
      /no saved keys|not registered in the panel/i,
      "لا توجد مفاتيح محفوظة لهذا السيرفر. افتح السكريبت ثم أعد المزامنة.",
    ],
    [/freeradius/i, "سُجّل الراوتر لكن خدمة FreeRADIUS لم تُعد التشغيل. افحصها من صفحة المراقبة."],
    [/psql|database|connection/i, "تعذّر الوصول إلى قاعدة البيانات على الخادم أثناء المزامنة."],
    [/ETIMEDOUT|timed out|SIGTERM/i, "انتهت مهلة أمر المزامنة على الخادم. أعد المحاولة."],
  ];
  for (const [pattern, reason] of known) if (pattern.test(text)) return reason;
  const last = text.split("\n").filter(Boolean).pop();
  return last ? `رفض الخادم المزامنة: ${last.slice(0, 200)}` : "تعذّرت المزامنة مع الخادم بلا رسالة.";
}

export function nextServerId(servers: Server[]): number {
  return servers.reduce((max, s) => Math.max(max, s.id), 226600000) + 1;
}

/** Each router gets its own fixed address inside the tunnel network. */
export function nextServerIp(servers: Server[]): string {
  const used = new Set(servers.map((s) => s.ip));
  for (let third = 11; third < 255; third += 1) {
    for (let fourth = 2; fourth < 255; fourth += 1) {
      const ip = `10.143.${third}.${fourth}`;
      if (!used.has(ip)) return ip;
    }
  }
  throw new Error("No free tunnel address");
}

export type LinkSettings = {
  /** Public address of the VPS that runs the tunnel server. */
  vpnHost: string;
  /** TCP port of the SSTP server. 443 on the VPS belongs to the website. */
  sstpPort: number;
  /** IPsec key of the L2TP server, the same for every router (see deploy/README.md). */
  ipsecSecret: string;
  /** Address of FreeRADIUS inside the tunnel. */
  radiusIp: string;
  coaPort: number;
  interim: string;
};

export type Credentials = {
  vpnUser: string;
  vpnPassword: string;
  radiusSecret: string;
  apiUser: string;
  apiPassword: string;
};

const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomString(length: number): string {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const n of bytes) out += ALPHABET.charAt(n % ALPHABET.length);
  return out;
}

/**
 * Fresh secrets for one router. Call from an event handler or a server handler, never at
 * module scope. A router keeps its secrets until the administration asks for new ones.
 */
export function generateCredentials(): Credentials {
  return {
    vpnUser: `karty-${randomString(8).toLowerCase()}`,
    vpnPassword: randomString(20),
    radiusSecret: randomString(32),
    apiUser: "karty-api",
    apiPassword: randomString(24),
  };
}

const TAG = "KARTY_RADIUS";
const TUNNEL_NAME = "KartyCloud";
const PROFILE = "KartyVpn";
const API_GROUP = "karty-api";
/** Every SNMP community the platform creates starts with this, so the script can remove it. */
export const SNMP_PREFIX = "karty-";
/** A fresh SNMP community for one router. Call from an event handler or a server handler. */
export const generateCommunity = () => `${SNMP_PREFIX}${randomString(14).toLowerCase()}`;
const BLOCK_LISTS = ["QUOTA_END", "QUOTA_DAILY_END", "UPTIME_DAILY_END", "EXPIRED", "DISABLED"];

const IPSEC_PROPOSAL =
  "/ip ipsec proposal set [find default=yes] auth-algorithms=sha256,sha1 enc-algorithms=aes-256-cbc,aes-128-cbc pfs-group=modp2048";

function cleanupLines(): string[] {
  return [
    `/radius remove [find comment="${TAG}"]`,
    `/ip firewall filter remove [find comment="${TAG}"]`,
    `/ip route remove [find comment="${TAG}"]`,
    `/interface l2tp-client remove [find name="${TUNNEL_NAME}"]`,
    `/interface sstp-client remove [find name="${TUNNEL_NAME}"]`,
    `/ppp profile remove [find name="${PROFILE}"]`,
    `/user remove [find comment="${TAG}"]`,
    `/user group remove [find name="${API_GROUP}"]`,
    `/snmp community remove [find name~"^${SNMP_PREFIX}"]`,
  ];
}

export const tunnelLabel = (tunnel: Tunnel) => (tunnel === "l2tp" ? "L2TP/IPsec" : "SSTP");

export function generateActivationScript(
  server: Server,
  managerName: string,
  link: LinkSettings,
  cred: Credentials,
): string {
  const tunnelLine =
    server.tunnel === "l2tp"
      ? `/interface l2tp-client add name=${TUNNEL_NAME} connect-to=${link.vpnHost} user="${cred.vpnUser}" password="${cred.vpnPassword}" profile=${PROFILE} allow=mschap2 add-default-route=no use-ipsec=yes ipsec-secret="${link.ipsecSecret}" disabled=no comment="${TAG}"`
      : `/interface sstp-client add name=${TUNNEL_NAME} connect-to=${link.vpnHost}:${link.sstpPort} user="${cred.vpnUser}" password="${cred.vpnPassword}" profile=${PROFILE} disabled=no comment="${TAG}"`;
  return [
    `# --- Karty Online | ${managerName} | ${server.name} (#${server.id}) ---`,
    `# --- RouterOS ${server.routeros} | ${tunnelLabel(server.tunnel)} | tunnel address ${server.ip} ---`,
    `# --- remove old ${TAG} config ---`,
    ...cleanupLines(),
    `# --- tunnel to the platform ---`,
    `/ppp profile add name="${PROFILE}"`,
    // The server accepts only the 2048-bit group; RouterOS offers the 1024-bit one by default.
    ...(server.tunnel === "l2tp" ? [IPSEC_PROPOSAL] : []),
    tunnelLine,
    `/ip route add dst-address=${link.radiusIp}/32 gateway=${TUNNEL_NAME} comment="${TAG}"`,
    `# --- block subscribers who are out of quota, expired or disabled ---`,
    ...BLOCK_LISTS.map(
      (list) => `/ip firewall filter add chain=forward action=drop src-address-list="${list}" comment="${TAG}"`,
    ),
    `# --- RADIUS for PPP and Hotspot ---`,
    `/ppp aaa set use-radius=yes accounting=yes interim-update=${link.interim}`,
    `/ip hotspot profile set [find name!=0] login-by=http-pap,http-chap,cookie,mac-cookie,https nas-port-type=wireless-802.11 use-radius=yes radius-accounting=yes radius-interim-update=${link.interim}`,
    `/radius incoming set accept=yes port=${link.coaPort}`,
    `/radius add service=ppp,hotspot protocol=udp address=${link.radiusIp} src-address=${server.ip} secret="${cred.radiusSecret}" timeout=3s disabled=no comment="${TAG}"`,
    ...(server.apiEnabled === false
      ? []
      : [
          `# --- limited API account, reachable only from the platform inside the tunnel ---`,
          `/user group add name=${API_GROUP} policy=api,read,write,test,!local,!telnet,!ssh,!ftp,!reboot,!policy,!winbox,!password,!web,!sniff,!sensitive,!romon`,
          `/user add name="${cred.apiUser}" password="${cred.apiPassword}" group=${API_GROUP} address=${link.radiusIp}/32 comment="${TAG}"`,
          `/ip service set [find name=api] port=${server.apiPort} address=${link.radiusIp}/32 disabled=no`,
        ]),
    ...(server.snmpEnabled && server.snmpCommunity
      ? [
          `# --- SNMP readings, answered only to the platform inside the tunnel ---`,
          `/snmp community add name="${server.snmpCommunity}" addresses=${link.radiusIp}/32 read-access=yes write-access=no`,
          `/snmp set enabled=yes`,
        ]
      : []),
  ].join("\n");
}

export function generateRemovalScript(server: Server, managerName: string): string {
  return [
    `# --- Karty Online | ${managerName} | ${server.name} (#${server.id}) ---`,
    `# --- remove ${TAG} config ---`,
    ...cleanupLines(),
    `/ppp aaa set use-radius=no accounting=no`,
    `/ip hotspot profile set [find name!=0] use-radius=no radius-accounting=no`,
    `/radius incoming set accept=no`,
    `/ip service set [find name=api] disabled=yes`,
  ].join("\n");
}

/**
 * Commands for the VPS terminal: they create the router's tunnel account with
 * its fixed address and register its RADIUS secret. Must use the same
 * credentials as the activation script.
 */
export function generateVpsCommands(server: Server, cred: Credentials): string {
  return [
    `# --- Karty Online | ${server.name} (#${server.id}) | run on the VPS ---`,
    `sudo karty-add-router '${server.name}' '${server.ip}' '${cred.vpnUser}' '${cred.vpnPassword}' '${cred.radiusSecret}'`,
    `# --- to remove this router from the VPS later ---`,
    `# sudo karty-remove-router '${server.ip}' '${cred.vpnUser}'`,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Subscribers of a network (Hotspot and PPPoE) and their speed packages.

export type ServiceType = "any" | "hotspot" | "pppoe";

export const SERVICE_LABEL: Record<ServiceType, string> = {
  any: "كل الخدمات",
  hotspot: "Hotspot",
  pppoe: "PPPoE",
};

/** A speed package a network sells to its subscribers. */
export type Package = {
  id: number;
  managerId: number;
  name: string;
  /** Mbps (a fraction for speeds under 1000k), 0 means no speed limit. */
  downMbps: number;
  upMbps: number;
  /** Validity: length of one subscription period, in minutes (a month is 30 days). */
  validMinutes: number;
  /** Time: minutes of connection the subscriber may use in total, 0 means no time limit. */
  timeMinutes: number;
  /** The only router (NAS) the package works on, or null for every router of the network. */
  serverId: number | null;
  /** Minutes without traffic after which the router closes the session, 0 means never. */
  idleMinutes: number;
  price: number;
};

export type Subscriber = {
  id: number;
  managerId: number;
  packageId: number;
  /** The only router the subscriber may use, or null for any router of the network. */
  serverId: number | null;
  service: ServiceType;
  username: string;
  password: string;
  firstName: string;
  lastName: string;
  /** Devices that may be connected at the same time. */
  sessions: number;
  /** Device the account is locked to (AA:BB:CC:DD:EE:FF), "" when not locked. */
  mac: string;
  /** Latest device observed by accounting; does not lock the account. */
  lastMac?: string;
  /** When the subscription ends: a day it works through, or an exact minute (see isExpiry). */
  expiresAt: string;
  suspended: boolean;
  mobile: string;
  address: string;
  notes: string;
  /** Address the router always gives this subscriber, "" for one from the pool. */
  staticIp: string;
  /** ISO date the account was added on. */
  createdAt: string;
  /** The card batch this account was generated in, null for a subscriber added by hand. */
  batchId: number | null;
  /** A card that locks itself to the first device that uses it. */
  lockMac: boolean;
  /**
   * The validity starts at the first login. Until then `expiresAt` is the last moment the
   * account may be used for the first time; after it, the exact end of the validity.
   */
  firstUse: boolean;
  /** The exact UTC second of that first login ("2026-12-23T12:18:45"), null before it. */
  startedAt: string | null;
  /** Router the subscriber is connected through now, null when offline. */
  onlineServerId: number | null;
  ip: string | null;
  usedBytes: number;
  /** Connection time FreeRADIUS has recorded, in seconds. */
  usedSeconds: number;
  /** The first connection, to the second when FreeRADIUS recorded it; null when never connected. */
  firstUsedAt: string | null;
  /** The start of the latest session (UTC second), null when never connected. */
  lastLoginAt?: string | null;
  /** Every open RADIUS session, not just the latest session for this username. */
  liveSessions?: LiveSession[];
  sessionKey?: string;
  /** The package's connection time is used up: the account works no more until renewed. */
  timeUp?: boolean;
};

export type LiveSession = { id: string; serverId: number; ip: string | null; mac: string; startedAt: string | null };

/** Permanent subscribers are separate from card stock and used cards in presentation. */
export const permanentSubscribers = <T extends Pick<Subscriber, "batchId">>(list: T[]) =>
  list.filter((s) => s.batchId === null);

/** The open sessions of one account, as the quick refresh sends them. */
export type LiveReading = { id: number; sessions: LiveSession[] };

/**
 * Who is connected now, laid over the account list between two full refreshes. An account
 * whose sessions did not change keeps its object, so its row is not drawn again.
 */
export function applyLive<T extends Pick<Subscriber, "id" | "onlineServerId" | "ip" | "liveSessions">>(
  list: T[],
  live: LiveReading[],
): T[] {
  const open = new Map(live.map((r) => [r.id, r.sessions]));
  let changed = false;
  const next = list.map((s) => {
    const sessions = open.get(s.id) ?? [];
    const before = s.liveSessions ?? [];
    const same =
      (s.onlineServerId === null) === (sessions.length === 0) &&
      before.length === sessions.length &&
      before.every((b, i) => b.id === sessions[i]?.id && b.ip === sessions[i]?.ip);
    if (same) return s;
    changed = true;
    const first = sessions[0];
    return { ...s, onlineServerId: first ? first.serverId : null, ip: first?.ip ?? null, liveSessions: sessions };
  });
  return changed ? next : list;
}

/** Counts sessions, including two simultaneous logins of one account. */
export function liveSessionCount(list: Pick<Subscriber, "onlineServerId" | "liveSessions">[], serverId?: number) {
  return list.reduce(
    (total, s) =>
      total +
      (s.liveSessions
        ? s.liveSessions.filter((r) => serverId === undefined || r.serverId === serverId).length
        : s.onlineServerId !== null && (serverId === undefined || s.onlineServerId === serverId)
          ? 1
          : 0),
    0,
  );
}

/** One visible row per session; actions still target the account and disconnect all its sessions. */
export function onlineSessionRows(list: Subscriber[]): Subscriber[] {
  return list.flatMap((s) =>
    s.liveSessions
      ? s.liveSessions.map((r) => ({
          ...s,
          liveSessions: [r],
          sessionKey: r.id,
          onlineServerId: r.serverId,
          ip: r.ip,
          lastMac: r.mac || s.lastMac || "",
          lastLoginAt: r.startedAt,
        }))
      : s.onlineServerId === null
        ? []
        : [s],
  );
}

/** Monitoring describes account validity separately from its connection. */
export function monitoringState(s: Standing, now: string): "شغّال" | "متصل" | "منتهي" | "موقوف" {
  const state = subscriberState(s, now);
  return state === "online" ? "متصل" : state === "offline" ? "شغّال" : state === "expired" ? "منتهي" : "موقوف";
}

export type SubscriberState = "online" | "offline" | "expired" | "suspended";

export const SUBSCRIBER_STATE_LABEL: Record<SubscriberState, string> = {
  online: "متصل",
  offline: "غير متصل",
  expired: "منتهي",
  suspended: "موقوف",
};

type Standing = Pick<Subscriber, "suspended" | "expiresAt" | "onlineServerId"> & Partial<Pick<Subscriber, "timeUp">>;

/** An account ends when its validity passes or its connection time is used up, whichever is first. */
export const usedUp = (sub: Pick<Subscriber, "usedSeconds">, pkg: Pick<Package, "timeMinutes"> | undefined) =>
  timeLeft(pkg, sub.usedSeconds) === 0;

export function subscriberState(s: Standing, today: string): SubscriberState {
  if (s.suspended) return "suspended";
  if (isExpired(s.expiresAt, today) || s.timeUp) return "expired";
  return s.onlineServerId === null ? "offline" : "online";
}

/** Broadband and hotspot are followed separately; an account open to both services has its own line. */
export function serviceFigures(list: (Standing & Pick<Subscriber, "service" | "liveSessions">)[], now: string) {
  // Accounts allowed on both services are the network's ordinary subscribers: counted with broadband.
  return (["pppoe", "hotspot"] as const).map((service) => {
    const own = list.filter((s) => (s.service === "hotspot") === (service === "hotspot"));
    const stats = subscriberStats(own, now);
    return { service, total: stats.total, online: liveSessionCount(own), expiringToday: stats.expiringToday };
  });
}

/**
 * The owner's dashboard keeps permanent subscribers and cards apart: the figures of the
 * subscribers with their sessions by service, and how many sessions each kind holds now.
 */
export function dashboardFigures(
  subscribers: (Standing & Pick<Subscriber, "service" | "liveSessions">)[],
  cards: Pick<Subscriber, "onlineServerId" | "liveSessions">[],
  now: string,
) {
  const hotspot = subscribers.filter((s) => s.service === "hotspot");
  const onlineHotspot = liveSessionCount(hotspot);
  const onlineSubscribers = liveSessionCount(subscribers);
  const onlineCards = liveSessionCount(cards);
  return {
    ...subscriberStats(subscribers, now),
    onlinePppoe: onlineSubscribers - onlineHotspot,
    onlineHotspot,
    onlineSubscribers,
    onlineCards,
    onlineTotal: onlineSubscribers + onlineCards,
  };
}

/** The six figures shown on top of a network's panel. */
export function subscriberStats(list: Standing[], today: string) {
  const stats = {
    total: list.length,
    online: 0,
    activeOffline: 0,
    active: 0,
    expired: 0,
    expiringToday: 0,
  };
  for (const s of list) {
    const state = subscriberState(s, today);
    if (state === "online") stats.online += 1;
    if (state === "offline") stats.activeOffline += 1;
    if (state === "online" || state === "offline") stats.active += 1;
    if (state === "expired") stats.expired += 1;
    const lastDay = new Date(expiryMs(s.expiresAt) - 1).toISOString().slice(0, 10);
    if (state !== "suspended" && state !== "expired" && lastDay === today.slice(0, 10)) {
      stats.expiringToday += 1;
    }
  }
  return stats;
}

/** AA:BB:CC:DD:EE:FF from any common spelling, "" when it is not a device address. */
export function normalizeMac(value: string): string {
  const hex = value.replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  if (hex.length !== 12 || /[^0-9a-fA-F:.\s-]/.test(value)) return "";
  return hex.match(/../g)?.join(":") ?? "";
}

export type MacSearch = "full" | "starts" | "ends";

/** An empty query matches everyone; separators and letter case are ignored. */
export function macMatches(mac: string, query: string, mode: MacSearch): boolean {
  const wanted = query.replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  if (!wanted) return true;
  const have = mac.replace(/:/g, "");
  if (mode === "starts") return have.startsWith(wanted);
  if (mode === "ends") return have.endsWith(wanted);
  return have === wanted;
}

/** A wa.me link for the account's number: spaces, dashes and a leading + are dropped. */
export function whatsappLink(mobile: string, message: string): string {
  const digits = mobile.replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * What a renewal does, shown before it is confirmed: the added period starts at the current
 * end, or now when the subscription already ended, and lasts one package validity.
 */
export function renewalPreview(
  expiresAt: string,
  minutes: number,
  now: string,
): { from: string; to: string; minutes: number; ended: boolean } {
  const end = expiryMs(expiresAt);
  const current = stampMs(now);
  const start = Math.max(end, current);
  const minute = (ms: number) => new Date(ms).toISOString().slice(0, 16);
  return { from: minute(start), to: minute(start + minutes * 60_000), minutes, ended: end <= current };
}

/** A renewal adds one package period after the current end, or after now when it already ended. */
export const renewedExpiry = (expiresAt: string, minutes: number, now: string): string =>
  renewalPreview(expiresAt, minutes, now).to;

export type SubscriberDraft = Pick<
  Subscriber,
  "username" | "password" | "firstName" | "sessions" | "mac" | "expiresAt" | "packageId" | "serverId" | "staticIp"
>;

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/** Arabic reason a subscriber cannot be saved, or null. `taken` are the other usernames. */
export function subscriberError(
  draft: SubscriberDraft,
  taken: string[],
  packages: Pick<Package, "id">[],
  servers: Pick<Server, "id">[],
): string | null {
  if (!draft.firstName.trim()) return "اكتب اسم المشترك.";
  if (!/^[A-Za-z0-9._@-]{4,10}$/.test(draft.username)) {
    return "اسم المستخدم من 4 إلى 10 أحرف إنجليزية أو أرقام، ويُسمح بـ . _ - @ فقط.";
  }
  if (taken.includes(draft.username)) return "اسم المستخدم مستخدم لمشترك آخر.";
  if (!/^[\x21-\x7e]{2,7}$/.test(draft.password)) {
    return "كلمة المرور من 2 إلى 7 أحرف إنجليزية أو أرقام أو رموز، بلا مسافات.";
  }
  if (!Number.isInteger(draft.sessions) || draft.sessions < 1 || draft.sessions > 50) {
    return "عدد الاتصالات من 1 إلى 50.";
  }
  if (draft.mac !== "" && normalizeMac(draft.mac) !== draft.mac) {
    return "الماك أدرس غير صحيح. مثال: AA:BB:CC:DD:EE:FF";
  }
  if (draft.staticIp !== "" && !IPV4.test(draft.staticIp)) {
    return "عنوان IP الثابت غير صحيح. مثال: 10.10.0.25";
  }
  if (!isExpiry(draft.expiresAt)) return "اختر تاريخ انتهاء الاشتراك.";
  if (!packages.some((p) => p.id === draft.packageId)) return "اختر باقة المشترك.";
  if (draft.serverId !== null && !servers.some((s) => s.id === draft.serverId)) {
    return "السيرفر المختار ليس من سيرفرات هذه الشبكة.";
  }
  return null;
}

/** Ten years. */
export const MAX_PACKAGE_MINUTES = 5_256_000;

/** The longest idle time a package may wait before the router closes the session: one day. */
export const MAX_IDLE_MINUTES = 1440;

export function packageError(pkg: Omit<Package, "id" | "managerId">): string | null {
  if (!pkg.name.trim()) return "اكتب اسم الباقة.";
  const speed = (n: number) => Number.isFinite(n) && n >= 0 && n <= 10000;
  if (!speed(pkg.downMbps) || !speed(pkg.upMbps)) {
    return "السرعة من 0 إلى 10000000 كيلوبت/ث، و0 يعني بلا حد.";
  }
  if (!Number.isInteger(pkg.validMinutes) || pkg.validMinutes < 1 || pkg.validMinutes > MAX_PACKAGE_MINUTES) {
    return "الصلاحية من دقيقة واحدة إلى 10 سنوات.";
  }
  if (!Number.isInteger(pkg.timeMinutes) || pkg.timeMinutes < 0 || pkg.timeMinutes > MAX_PACKAGE_MINUTES) {
    return "الوقت رقم صحيح، و0 يعني بلا حد للوقت.";
  }
  if (!Number.isInteger(pkg.idleMinutes) || pkg.idleMinutes < 0 || pkg.idleMinutes > MAX_IDLE_MINUTES) {
    return "مدة الفصل عند عدم الاستخدام من 0 (بلا فصل) إلى 1440 دقيقة.";
  }
  if (!(pkg.price >= 0)) return "السعر لا يكون سالباً.";
  return null;
}

/** "بلا حد" or "40 ساعة": the connection time a package allows. */
export const timeLabel = (minutes: number) => (minutes === 0 ? "بلا حد" : durationLabel(minutes));

/** A speed in kilobits per second, the unit the panel shows and the router is told. */
export const speedKbps = (mbps: number) => Math.round(mbps * 1000);

/** "5000k / 2000k" as the subscriber sees it: download first. */
export function speedLabel(pkg: Pick<Package, "downMbps" | "upMbps">): string {
  if (pkg.downMbps === 0 && pkg.upMbps === 0) return "بلا حد";
  return `${speedKbps(pkg.downMbps)}k / ${speedKbps(pkg.upMbps)}k`;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return bytes > 0 ? `${Math.ceil(bytes / 1024)} KB` : "0";
}

export type RadiusRow = { attribute: string; op: string; value: string };

/** How often a router reports an open session to FreeRADIUS. */
export const INTERIM_SECONDS = 60;
/** A session silent for this long after it had been reporting is closed as lost. */
export const STALE_SECONDS = 3 * 60;
/** A session that never reported at all is closed after this long. */
export const SILENT_SECONDS = 3600;

/** How often the panel asks who is connected now, the whole account list, and the platform's records. */
export const LIVE_REFRESH_MS = 5_000;
export const LIST_REFRESH_MS = 30_000;
export const PLATFORM_REFRESH_MS = 60_000;
/** Repairs of old accounts run this far apart, and ended cards are deleted once a day. */
export const UPKEEP_MS = 5 * 60_000;
export const CARD_CLEANUP_MS = 24 * 3600_000;
/** True when a job last run at `last` (0 = never) is due again at `now`. */
export const due = (last: number, every: number, now: number) => last === 0 || now - last >= every;

/**
 * An open session whose router stopped reporting it (power cut, restart, lost link): the
 * device is gone although no stop was recorded. Times are epoch seconds.
 */
export function sessionStale(session: { start: number; update: number | null }, now: number): boolean {
  const last = Math.max(session.start, session.update ?? 0);
  const reported = session.update !== null && session.update > session.start;
  return now - last > (reported ? STALE_SECONDS : SILENT_SECONDS);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * FreeRADIUS refuses logins from this moment on and ends an open session at it. It reads the
 * value in its server's own clock, so `offsetMinutes` is how far that clock is ahead of UTC.
 */
export function radiusExpiration(expiresAt: string, offsetMinutes = 0): string {
  const local = new Date(expiryMs(expiresAt) + offsetMinutes * 60_000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${MONTHS[local.getUTCMonth()] ?? "Jan"} ${two(local.getUTCDate())} ${local.getUTCFullYear()} ${two(local.getUTCHours())}:${two(local.getUTCMinutes())}:${two(local.getUTCSeconds())}`;
}

/**
 * A FreeRADIUS group that refuses every router except `routerIps`. A subscriber's own check
 * rows must all match, so they can name one router only; and FreeRADIUS reads a
 * NAS-IP-Address value from the database as an address, never as a pattern. The group says
 * the opposite instead: "not this router and not that one" means refuse.
 */
export function routerGroup(routerIps: string[]): { name: string; check: RadiusRow[] } {
  const ips = [...new Set(routerIps)].sort();
  // Two 32-bit FNV-1a passes: a short stable name whatever the number of routers.
  const hash = (seed: number) => {
    let h = seed;
    for (const ch of ips.join(",")) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    return h.toString(16).padStart(8, "0");
  };
  return {
    name: `${ROUTER_GROUP_PREFIX}${hash(2166136261)}${hash(40389)}`,
    check: [
      ...ips.map((ip) => ({ attribute: "NAS-IP-Address", op: "!=", value: ip })),
      { attribute: "Auth-Type", op: ":=", value: "Reject" },
    ],
  };
}

/** Every router group this platform writes starts with it, so stale ones can be found. */
export const ROUTER_GROUP_PREFIX = "karty-nas-";

/**
 * What FreeRADIUS checks (radcheck) and sends back (radreply) for one subscriber.
 * `routerIps` are the tunnel addresses of the routers the subscriber may use; a
 * subscriber never gets in through another network's router. With several routers the
 * limit is the group named in `group` (see `routerGroup`), not a check row.
 */
export function radiusRows(
  sub: Pick<Subscriber, "password" | "sessions" | "mac" | "expiresAt" | "suspended" | "service"> &
    Partial<Pick<Subscriber, "staticIp" | "firstUse" | "startedAt">>,
  pkg:
    | (Pick<Package, "downMbps" | "upMbps"> & Partial<Pick<Package, "timeMinutes" | "validMinutes" | "idleMinutes">>)
    | undefined,
  network: Pick<Manager, "expiresAt" | "suspended"> & Partial<Pick<Manager, "idleMinutes">>,
  routerIps: string[],
  /** Minutes the FreeRADIUS server's clock is ahead of UTC at a given instant. */
  offsetAt: (ms: number) => number = () => 0,
): { check: RadiusRow[]; reply: RadiusRow[]; group: string | null } {
  const end = expiryMs(sub.expiresAt) < expiryMs(network.expiresAt) ? sub.expiresAt : network.expiresAt;
  const check: RadiusRow[] = [
    { attribute: "Cleartext-Password", op: ":=", value: sub.password },
    { attribute: "Simultaneous-Use", op: ":=", value: String(sub.sessions) },
    { attribute: "Expiration", op: ":=", value: radiusExpiration(end, offsetAt(expiryMs(end))) },
  ];
  if (sub.suspended || network.suspended || routerIps.length === 0) {
    check.push({ attribute: "Auth-Type", op: ":=", value: "Reject" });
  }
  const [only] = routerIps;
  if (routerIps.length === 1 && only) {
    check.push({ attribute: "NAS-IP-Address", op: "==", value: only });
  }
  const group = routerIps.length > 1 ? routerGroup(routerIps).name : null;
  if (sub.service === "pppoe") {
    check.push({ attribute: "Service-Type", op: "==", value: "Framed-User" });
  }
  if (sub.service === "hotspot") {
    check.push({ attribute: "Service-Type", op: "==", value: "Login-User" });
  }
  if (sub.mac) check.push({ attribute: "Calling-Station-Id", op: "==", value: sub.mac });
  // FreeRADIUS adds up the time of every session, ends the session when the package's time
  // runs out and refuses the next login. Exact seconds: no rounding up.
  if (pkg?.timeMinutes) {
    check.push({ attribute: "Max-All-Session", op: ":=", value: String(pkg.timeMinutes * 60) });
  }
  const reply: RadiusRow[] = [];
  // A validity that starts at the first login: that first session may last no longer than the
  // validity itself. From the second login on, FreeRADIUS counts down to the exact end.
  const pending = pendingValidity(sub, pkg);
  if (pending !== null) reply.push({ attribute: "Session-Timeout", op: ":=", value: String(pending) });
  // The router closes a session that carried no traffic for this long, so a time card stops
  // counting when its holder walks away.
  if (network.idleMinutes) {
    reply.push({ attribute: "Idle-Timeout", op: ":=", value: String(network.idleMinutes * 60) });
  }
  // The router reports the session every minute: usage is current, and a session that stops
  // reporting is known to be gone.
  reply.push({ attribute: "Acct-Interim-Interval", op: ":=", value: String(INTERIM_SECONDS) });
  if (sub.staticIp) reply.push({ attribute: "Framed-IP-Address", op: ":=", value: sub.staticIp });
  if (pkg && (pkg.downMbps > 0 || pkg.upMbps > 0)) {
    // MikroTik reads rx/tx from the router's side: upload first, then download.
    reply.push({
      attribute: "Mikrotik-Rate-Limit",
      op: ":=",
      value: `${speedKbps(pkg.upMbps)}k/${speedKbps(pkg.downMbps)}k`,
    });
  }
  return { check, reply, group };
}

/**
 * Tunnel addresses a subscriber may log in through: his own fixed router, else the
 * router his package is tied to, else every working router of the network.
 */
export function allowedRouterIps(
  sub: Pick<Subscriber, "serverId">,
  servers: Pick<Server, "id" | "ip" | "state">[],
  pkg?: Pick<Package, "serverId">,
): string[] {
  const only = sub.serverId ?? pkg?.serverId ?? null;
  return servers.filter((s) => s.state !== "موقوف" && (only === null || s.id === only)).map((s) => s.ip);
}

// ---------------------------------------------------------------------------
// Cards: accounts generated in batches. A card is a subscriber with a batch.

export type CardBatch = {
  id: number;
  managerId: number;
  name: string;
  packageId: number;
  /** What one card of the batch sells for. */
  price: number;
  /** ISO date the batch was generated on. */
  createdAt: string;
};

export type CardCharset = "digits" | "mixed";

/** Letters and digits that are not mistaken for one another on a printed card. */
const CARD_ALPHABET: Record<CardCharset, string> = {
  digits: "0123456789",
  mixed: "abcdefghjkmnpqrstuvwxyz23456789",
};

export type BatchInput = {
  managerId: number;
  name: string;
  packageId: number;
  /** The only router the cards work on, null for any router of the network. */
  serverId: number | null;
  service: ServiceType;
  price: number;
  sessions: number;
  count: number;
  /** Written before the random part of every username. */
  prefix: string;
  userLength: number;
  passLength: number;
  charset: CardCharset;
  /** The password of each card is its username. */
  samePassword: boolean;
  /** One password for the whole batch, "" for a random one per card. */
  fixedPassword: string;
  /** Each card locks itself to the first device that uses it. */
  lockMac: boolean;
  /** The package's validity starts at each card's first login, not when the batch is made. */
  firstUse: boolean;
  /** With `firstUse`: the last moment a card may be used for the first time. Else: its end. */
  expiresAt: string;
};

/** How many cards of a batch exist, were used, are still new and stopped working. */
export function batchCounts(cards: (Standing & Reading)[], now: string) {
  const counts = { total: cards.length, used: 0, fresh: 0, ended: 0 };
  for (const card of cards) {
    const state = cardState(card, now);
    if (cardUsed(card)) counts.used += 1;
    if (state === "new") counts.fresh += 1;
    if (state === "expired" || state === "suspended") counts.ended += 1;
  }
  return counts;
}

export const MAX_BATCH_CARDS = 1000;
/** Lengths a card's name and password may have, and the ones a new batch starts with. */
export const USER_LENGTHS = { min: 4, max: 10, start: 6 } as const;
export const PASS_LENGTHS = { min: 2, max: 7, start: 3 } as const;

/** Arabic reason a batch cannot be generated, or null. */
export function batchError(
  input: BatchInput,
  packages: Pick<Package, "id">[],
  servers: Pick<Server, "id">[],
): string | null {
  const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (!input.name.trim()) return "اكتب اسم الدفعة.";
  if (!packages.some((p) => p.id === input.packageId)) return "اختر باقة الكروت.";
  if (input.serverId !== null && !servers.some((s) => s.id === input.serverId)) {
    return "السيرفر المختار ليس من سيرفرات هذه الشبكة.";
  }
  if (!whole(input.count, 1, MAX_BATCH_CARDS)) return `عدد الكروت من 1 إلى ${MAX_BATCH_CARDS} في الدفعة.`;
  if (!whole(input.sessions, 1, 50)) return "عدد الاتصالات من 1 إلى 50.";
  if (!(input.price >= 0)) return "السعر لا يكون سالباً.";
  if (!/^[A-Za-z0-9._-]{0,12}$/.test(input.prefix)) {
    return "البادئة حتى 12 حرفاً إنجليزياً أو رقماً، ويُسمح بـ . _ - فقط.";
  }
  // Cards are hotspot accounts only: users and broadband subscriptions are added by hand.
  if (input.service !== "hotspot") return "البطاقات تعمل على الهوتسبوت فقط.";
  if (!whole(input.userLength, USER_LENGTHS.min, USER_LENGTHS.max)) {
    return `طول اسم المستخدم من ${USER_LENGTHS.min} إلى ${USER_LENGTHS.max}.`;
  }
  const fullLength = input.prefix.length + input.userLength;
  if (fullLength > USER_LENGTHS.max) return "اسم المستخدم مع البادئة لا يتجاوز 10 خانات.";
  if (input.samePassword && fullLength > PASS_LENGTHS.max) {
    return "عند مطابقة كلمة المرور لاسم المستخدم لا يتجاوز مجموعهما 7 خانات.";
  }
  if (!input.samePassword && !input.fixedPassword && !whole(input.passLength, PASS_LENGTHS.min, PASS_LENGTHS.max)) {
    return `طول كلمة المرور من ${PASS_LENGTHS.min} إلى ${PASS_LENGTHS.max}.`;
  }
  // Enough room that cards stay hard to guess and new names are easy to find.
  if (CARD_ALPHABET[input.charset].length ** input.userLength < input.count * 100) {
    return "طول اسم المستخدم قصير لهذا العدد من الكروت. زد الطول أو اختر أحرفاً وأرقاماً.";
  }
  if (!input.samePassword && input.fixedPassword !== "" && !/^[\x21-\x7e]{2,7}$/.test(input.fixedPassword)) {
    return "الباسورد الثابت من 2 إلى 7 أحرف إنجليزية أو أرقام أو رموز، بلا مسافات.";
  }
  if (!isExpiry(input.expiresAt)) {
    return input.firstUse ? "اختر آخر موعد لتفعيل الكروت." : "اختر تاريخ انتهاء الكروت.";
  }
  return null;
}

/**
 * Usernames and passwords of a new batch. `taken` says whether a username is already
 * used; `pick(n)` returns a random whole number below n.
 */
export function generateCards(
  input: Pick<
    BatchInput,
    "count" | "prefix" | "userLength" | "passLength" | "charset" | "samePassword" | "fixedPassword"
  >,
  taken: (username: string) => boolean,
  pick: (below: number) => number,
): { username: string; password: string }[] {
  const letters = CARD_ALPHABET[input.charset];
  const random = (length: number) => Array.from({ length }, () => letters[pick(letters.length)] ?? "0").join("");
  const made = new Set<string>();
  const cards: { username: string; password: string }[] = [];
  // The attempt cap only ends a search that cannot succeed; batchError leaves plenty of room.
  for (let tries = 0; cards.length < input.count && tries < input.count * 50; tries += 1) {
    const username = `${input.prefix}${random(input.userLength)}`;
    if (made.has(username) || taken(username)) continue;
    made.add(username);
    const password = input.samePassword ? username : input.fixedPassword || random(input.passLength);
    cards.push({ username, password });
  }
  return cards;
}

type Reading = Pick<Subscriber, "usedBytes" | "onlineServerId"> &
  Partial<Pick<Subscriber, "usedSeconds" | "firstUsedAt" | "startedAt">>;

/** A card counts as used once someone connected with it. */
export const cardUsed = (s: Reading) =>
  s.usedBytes > 0 || s.onlineServerId !== null || (s.usedSeconds ?? 0) > 0 || Boolean(s.firstUsedAt || s.startedAt);

/** Unused cards are stock, not subscribers: they count toward nothing until first used. */
export const countsAsSubscriber = (s: Reading & Pick<Subscriber, "batchId">) => s.batchId === null || cardUsed(s);

export type CardState = "new" | "used" | "expired" | "suspended";

export const CARD_STATE_LABEL: Record<CardState, string> = {
  new: "جديد",
  used: "مستخدم",
  expired: "منتهي",
  suspended: "موقوف",
};

export function cardState(s: Standing & Reading, today: string): CardState {
  if (s.suspended) return "suspended";
  if (isExpired(s.expiresAt, today) || s.timeUp) return "expired";
  return cardUsed(s) ? "used" : "new";
}

/** A CSV that Excel opens with Arabic intact: BOM first, every cell quoted. */
export function toCsv(rows: string[][]): string {
  const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
  return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}`;
}

// ---------------------------------------------------------------------------
// Card designs: how a card looks on paper, and how many fit on a printed sheet.

export const DESIGN_FIELDS = ["network", "package", "username", "password", "price", "time"] as const;
export type DesignField = (typeof DESIGN_FIELDS)[number];

export const DESIGN_FIELD_LABEL: Record<DesignField, string> = {
  network: "اسم الشبكة",
  package: "اسم الباقة",
  username: "اسم المستخدم",
  password: "كلمة المرور",
  price: "السعر",
  time: "الوقت أو الصلاحية",
};

/** Words printed before a value when the design asks for captions. */
export const DESIGN_CAPTION: Partial<Record<DesignField, string>> = {
  password: "كلمة المرور",
  price: "السعر",
};

export type FieldLayout = {
  show: boolean;
  /** Centre of the text, as a percentage of the card from its left and top edges. */
  x: number;
  y: number;
  /** Text height as a percentage of the card's height. */
  size: number;
  color: string;
};

export type CardDesign = {
  id: number;
  managerId: number;
  name: string;
  /** Printed size of one card in millimetres. */
  width: number;
  height: number;
  /** Colour behind the card, seen where there is no picture. */
  background: string;
  /** Address of the background picture, "" when the card has none. */
  image: string;
  /** Print «المستخدم:» and the like before the values. */
  labels: boolean;
  /** Written after the price. */
  currency: string;
  fields: Record<DesignField, FieldLayout>;
  /** How the cards are laid out on the printed A4 sheet. */
  sheet: SheetSettings;
  createdBy: string;
  createdAt: string;
};

export type SheetSettings = {
  /** Cards across and down one sheet; 0 fits as many as the card's size allows. */
  columns: number;
  rows: number;
  /** The sheet lies on its long side. */
  landscape: boolean;
  /** Millimetres: the empty edge of the sheet and the space between cards. */
  margin: number;
  gap: number;
  /** Thin dashed lines around each card to cut along. */
  cutLines: boolean;
};

export const DEFAULT_SHEET: SheetSettings = {
  columns: 0,
  rows: 0,
  landscape: false,
  margin: 8,
  gap: 2,
  cutLines: true,
};

export const MIN_CARD = { width: 20, height: 12 } as const;

export const DESIGN_SIZES = [
  { id: "small", label: "صغير — 50 × 30 مم", width: 50, height: 30 },
  { id: "medium", label: "وسط — 70 × 40 مم", width: 70, height: 40 },
  { id: "large", label: "بطاقة — 85 × 54 مم", width: 85, height: 54 },
] as const;

/** An A4 sheet in millimetres. */
export const SHEET = { width: 210, height: 297 } as const;

/** The sheet's size as it is printed: turned when it lies on its long side. */
export const sheetSize = (sheet: Pick<SheetSettings, "landscape">) =>
  sheet.landscape ? { width: SHEET.height, height: SHEET.width } : { width: SHEET.width, height: SHEET.height };

/** A background picture is shrunk in the browser until its text form fits this length. */
export const MAX_DESIGN_IMAGE_CHARS = 600_000;

/** The design a network starts from, and the one cards print with when it has none. */
export function defaultDesign(managerId: number): CardDesign {
  const at = (x: number, y: number, size: number): FieldLayout => ({
    show: true,
    x,
    y,
    size,
    color: "#ffffff",
  });
  return {
    id: 0,
    managerId,
    name: "",
    width: 70,
    height: 40,
    background: "#0f766e",
    image: "",
    labels: true,
    currency: "₪",
    sheet: DEFAULT_SHEET,
    fields: {
      network: at(50, 15, 11),
      package: at(50, 31, 8),
      username: at(50, 52, 12),
      password: at(50, 71, 10),
      price: at(22, 89, 8),
      time: at(78, 89, 8),
    },
    createdBy: "",
    createdAt: "",
  };
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** Arabic reason a design cannot be saved, or null. */
export function designError(design: Omit<CardDesign, "id" | "createdBy" | "createdAt">): string | null {
  const name = design.name.trim();
  if (!name) return "اكتب اسم التصميم.";
  if (name.length > 60) return "اسم التصميم حتى 60 حرفاً.";
  const { sheet } = design;
  const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (!whole(sheet.margin, 0, 30)) return "هامش الورقة من 0 إلى 30 مم.";
  if (!whole(sheet.gap, 0, 20)) return "المسافة بين الكروت من 0 إلى 20 مم.";
  if (!whole(sheet.columns, 0, 12)) return "عدد الأعمدة من 1 إلى 12.";
  if (!whole(sheet.rows, 0, 30)) return "عدد الصفوف من 1 إلى 30.";
  const page = sheetSize(sheet);
  const maxWidth = page.width - sheet.margin * 2;
  const maxHeight = page.height - sheet.margin * 2;
  if (!whole(design.width, MIN_CARD.width, maxWidth)) {
    return `عرض الكرت من ${MIN_CARD.width} إلى ${maxWidth} مم.`;
  }
  if (!whole(design.height, MIN_CARD.height, maxHeight)) {
    return `ارتفاع الكرت من ${MIN_CARD.height} إلى ${maxHeight} مم.`;
  }
  const fit = sheetLayout(design);
  if (sheet.columns > fit.columns || sheet.rows > fit.rows) {
    return `هذا المقاس يتسع لـ ${fit.columns} عمود و${fit.rows} صف فقط في الورقة. صغّر الكرت أو قلّل العدد.`;
  }
  if (!HEX_COLOR.test(design.background)) return "اختر لون خلفية الكرت.";
  if (design.currency.length > 8) return "رمز العملة حتى 8 أحرف.";
  if (design.image.length > MAX_DESIGN_IMAGE_CHARS) return "صورة الخلفية كبيرة. اختر صورة أصغر.";
  // A card nobody can log in with is not a card.
  if (!design.fields.username.show) return "اسم المستخدم يجب أن يظهر على الكرت.";
  for (const field of DESIGN_FIELDS) {
    const at = design.fields[field];
    const inside = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;
    if (!inside(at.x) || !inside(at.y)) return `موضع «${DESIGN_FIELD_LABEL[field]}» خارج الكرت.`;
    if (!(at.size >= 3 && at.size <= 40)) return `حجم خط «${DESIGN_FIELD_LABEL[field]}» من 3 إلى 40.`;
    if (!HEX_COLOR.test(at.color)) return `اختر لون «${DESIGN_FIELD_LABEL[field]}».`;
  }
  return null;
}

/**
 * Cards across and down one A4 sheet: as many as fit, or the count the design asks for
 * when that is fewer.
 */
export function sheetLayout(design: Pick<CardDesign, "width" | "height"> & { sheet?: SheetSettings }) {
  const sheet = design.sheet ?? DEFAULT_SHEET;
  const page = sheetSize(sheet);
  const fit = (room: number, size: number) =>
    Math.max(0, Math.floor((room - sheet.margin * 2 + sheet.gap) / (size + sheet.gap)));
  const most = { columns: fit(page.width, design.width), rows: fit(page.height, design.height) };
  const columns = sheet.columns > 0 ? Math.min(sheet.columns, most.columns) : most.columns;
  const rows = sheet.rows > 0 ? Math.min(sheet.rows, most.rows) : most.rows;
  return { columns, rows, perPage: columns * rows };
}

/** The largest whole-millimetre card that puts `columns` × `rows` cards on the sheet. */
export function fitCardSize(sheet: SheetSettings): { width: number; height: number } {
  const page = sheetSize(sheet);
  const side = (room: number, count: number) =>
    Math.floor((room - sheet.margin * 2 - sheet.gap * (count - 1)) / Math.max(1, count));
  return {
    width: side(page.width, sheet.columns),
    height: side(page.height, sheet.rows),
  };
}

/** The cards of each printed sheet, in order. */
export function sheetPages<T>(cards: T[], perPage: number): T[][] {
  if (perPage < 1) return [];
  const pages: T[][] = [];
  for (let i = 0; i < cards.length; i += perPage) pages.push(cards.slice(i, i + perPage));
  return pages;
}

export type CardFace = Record<DesignField, string>;

/** The words printed on one card. A package without a time limit prints its validity. */
export function cardFace(
  card: Pick<Subscriber, "username" | "password">,
  price: number,
  pkg: Pick<Package, "name" | "timeMinutes" | "validMinutes"> | undefined,
  network: string,
  currency: string,
): CardFace {
  return {
    network,
    package: pkg?.name ?? "",
    username: card.username,
    password: card.password,
    price: `${price.toLocaleString("en-US")} ${currency}`.trim(),
    time: !pkg ? "" : durationLabel(pkg.timeMinutes > 0 ? pkg.timeMinutes : pkg.validMinutes),
  };
}

/** One ICMP probe, never a guessed latency. Linux ping prints decimals in C locale. */
export function pingReading(output: string): { ping: number | null; loss: number } {
  const latency = output.match(/time[=<]([\d.]+)\s*ms/);
  const lost = output.match(/([\d.]+)% packet loss/);
  return {
    ping: latency ? Math.round(Number(latency[1]) * 10) / 10 : null,
    loss: lost ? Number(lost[1]) : latency ? 0 : 100,
  };
}

/** HTTPS previews are embedded; main-domain VPS sessions remain same-site. */
export function sessionCookiePolicy(host: string, forwardedProto: string | undefined) {
  const preview = /(?:^|\.)lovable\.app(?::\d+)?$/.test(host);
  return {
    httpOnly: true,
    secure: preview || forwardedProto === "https",
    sameSite: preview ? ("none" as const) : ("lax" as const),
    path: "/",
  };
}

/** A signed-in account is signed out after this much time without any activity. */
export const SESSION_IDLE_MINUTES = 60;

/** True once the last activity (ms) is older than the idle limit. */
export const idleExpired = (lastActivityMs: number, nowMs: number) =>
  nowMs - lastActivityMs >= SESSION_IDLE_MINUTES * 60_000;

export const IDLE_SIGNED_OUT = "تم تسجيل خروجك.. الرجاء التسجيل مرة اخرى      ";

/** Open RADIUS sessions include cards and expired accounts until their session closes. */
export function connectedAccounts<T extends Pick<Subscriber, "id" | "onlineServerId">>(list: T[]): T[] {
  return [...new Map(list.filter((s) => s.onlineServerId !== null).map((s) => [s.id, s])).values()];
}

/** One line per card for a plain text file: "username:password", or the name alone when both match. */
export function cardsText(cards: Pick<Subscriber, "username" | "password">[]): string {
  return cards.map((c) => (c.password === c.username ? c.username : `${c.username}:${c.password}`)).join("\r\n");
}

/** Used and total memory from Linux /proc/meminfo. Cache the kernel can free is not "used". */
export function memoryReading(meminfo: string): { usedBytes: number; totalBytes: number } | null {
  const kb = (name: string) => {
    const found = new RegExp(`^${name}:\\s+(\\d+) kB`, "m").exec(meminfo);
    return found ? Number(found[1]) * 1024 : null;
  };
  const total = kb("MemTotal");
  const available = kb("MemAvailable");
  if (total === null || available === null || total <= 0) return null;
  return { usedBytes: Math.max(0, total - available), totalBytes: total };
}

/** An open RADIUS session, as the router that holds it knows it. */
export type OpenSession = { username: string; sessionId: string; ip: string | null };

/** The attributes of a RADIUS Disconnect-Request that ends one session on a MikroTik router. */
export function disconnectRequest(session: OpenSession): string {
  const quote = (value: string) => `"${value.replace(/[\\"]/g, "\\$&")}"`;
  return [
    `User-Name = ${quote(session.username)}`,
    ...(session.sessionId ? [`Acct-Session-Id = ${quote(session.sessionId)}`] : []),
    ...(session.ip ? [`Framed-IP-Address = ${session.ip}`] : []),
  ].join("\n");
}

/** CoA identifies the same PPP/HotSpot session and resets its remaining lifetime. */
export function sessionTimeoutRequest(session: OpenSession, seconds: number): string {
  if (!Number.isInteger(seconds) || seconds <= 0 || seconds > 4_294_967_295)
    throw new Error("Invalid session timeout");
  return `${disconnectRequest(session)}\nSession-Timeout = ${seconds}`;
}

export type Period = { from: string; to: string };

/** ISO days of the periods the dashboard offers, ending today. */
export function periodDays(kind: "today" | "yesterday" | "week" | "month", today: string): Period {
  if (kind === "yesterday") return { from: addDays(today, -1), to: addDays(today, -1) };
  if (kind === "week") return { from: addDays(today, -6), to: today };
  if (kind === "month") return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: today, to: today };
}

/** The day a UTC stamp falls on for a viewer whose clock is `offsetMinutes` ahead of UTC. */
export function localDay(stamp: string, offsetMinutes: number): string {
  if (stamp.length === 10 || offsetMinutes === 0) return stamp.slice(0, 10);
  return new Date(stampMs(stamp) + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

/**
 * Card figures of a period: what was generated and first used in it, and how the stock stands
 * now. The period's days are the viewer's own days (`offsetMinutes` ahead of UTC).
 */
export function cardPeriodStats(
  cards: (Standing & Reading & Pick<Subscriber, "createdAt" | "firstUsedAt">)[],
  period: Period,
  now: string,
  offsetMinutes = 0,
) {
  const inside = (stamp: string | null) => {
    const day = stamp ? localDay(stamp, offsetMinutes) : undefined;
    return day !== undefined && day >= period.from && day <= period.to;
  };
  const stats = { generated: 0, activated: 0, online: 0, working: 0, expired: 0, available: 0 };
  for (const card of cards) {
    const state = cardState(card, now);
    if (inside(card.createdAt)) stats.generated += 1;
    if (inside(card.firstUsedAt)) stats.activated += 1;
    if (card.onlineServerId !== null) stats.online += 1;
    if (state === "used") stats.working += 1;
    if (state === "expired") stats.expired += 1;
    if (state === "new") stats.available += 1;
  }
  return stats;
}

/** How many accounts were added on each of the last `days` days, oldest first. */
export function dailyCounts(
  list: Pick<Subscriber, "createdAt">[],
  today: string,
  days = 14,
): { day: string; count: number }[] {
  const tally = new Map<string, number>();
  for (const s of list) tally.set(s.createdAt, (tally.get(s.createdAt) ?? 0) + 1);
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(today, i - days + 1);
    return { day, count: tally.get(day) ?? 0 };
  });
}

/** "YYYY-MM-DDTHH:MM" as a clock in `timeZone` shows the instant `ms`; UTC when the zone is unknown. */
function zoneClock(ms: number, timeZone: string, seconds = false): string {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(ms));
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
    const minute = `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
    return seconds ? `${minute}:${part("second")}` : minute;
  } catch {
    return new Date(ms).toISOString().slice(0, seconds ? 19 : 16);
  }
}

/** "2026-12-30T23:00" as the panel shows a time: "2026-12-30 11:00 PM". */
export function twelveHour(clock: string): string {
  const [day = "", time = ""] = clock.split("T");
  const [hours = "0", ...rest] = time.split(":");
  const hour = Number(hours);
  return `${day} ${hour % 12 || 12}:${rest.join(":")} ${hour < 12 ? "AM" : "PM"}`;
}

/** An account's end as the platform's own clock shows it, for a date-and-time box. */
export function toZone(expiresAt: string, timeZone: string): string {
  // A day-long end is shown as that day's last minute.
  return zoneClock(expiryMs(expiresAt) - (expiresAt.length === 10 ? 60_000 : 0), timeZone);
}

/**
 * The same end moved to `endHour` o'clock of its own day on the platform's clock, so every
 * subscription of a network stops at one known hour. Periods shorter than a day are left alone.
 */
export function atEndHour(
  expiresAt: string,
  endHour: number | null | undefined,
  timeZone: string,
  periodMinutes = 1440,
): string {
  if (endHour === null || endHour === undefined || periodMinutes < 1440) return expiresAt;
  const day = toZone(expiresAt, timeZone).slice(0, 10);
  return fromZone(`${day}T${String(endHour).padStart(2, "0")}:00`, timeZone);
}

/** "11:00 PM" for hour 23. */
export const hourLabel = (hour: number) => `${hour % 12 || 12}:00 ${hour < 12 ? "AM" : "PM"}`;

/** The UTC minute of a date and time typed on the platform's own clock. */
export function fromZone(local: string, timeZone: string): string {
  const guess = Date.parse(`${local}:00Z`);
  const ahead = Date.parse(`${zoneClock(guess, timeZone)}:00Z`) - guess;
  return new Date(guess - ahead).toISOString().slice(0, 16);
}

/** "2027-01-10" for a day-long end, "2027-01-10 14:30" for an exact one, on the platform's clock. */
export function expiryLabel(expiresAt: string, timeZone: string): string {
  if (expiresAt.length === 10) return expiresAt;
  // An end counted from a first login is exact to the second, and shown so.
  return twelveHour(zoneClock(expiryMs(expiresAt), timeZone, expiresAt.length === 19));
}

/** A moment (a first login) on the platform's own clock: "2026-12-23 14:18:45". */
export function momentLabel(stamp: string, timeZone: string): string {
  return twelveHour(zoneClock(stampMs(stamp), timeZone, stamp.length === 19));
}

/** "3 يوم و4 ساعة", "25 دقيقة" or "انتهى": how long until an account ends. */
export function remainingLabel(expiresAt: string, now: string): string {
  const minutes = Math.floor((expiryMs(expiresAt) - stampMs(now)) / 60_000);
  if (minutes <= 0) return "انتهى";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const n = (value: number) => value.toLocaleString("en-US");
  if (days > 0) return hours > 0 ? `${n(days)} يوم و${n(hours)} ساعة` : `${n(days)} يوم`;
  if (hours > 0) {
    return minutes % 60 > 0 ? `${n(hours)} ساعة و${n(minutes % 60)} دقيقة` : `${n(hours)} ساعة`;
  }
  return `${n(minutes)} دقيقة`;
}

// ---------------------------------------------------------------------------
// Operations log: who did what, in the words the panel shows.

export type LogEntry = {
  id: number;
  /** UTC second the action happened at. */
  at: string;
  actor: string;
  action: string;
  target: string;
};

export const ACTION_LABEL: Record<string, string> = {
  login: "تسجيل دخول",
  login_failed: "محاولة دخول خاطئة",
  manager_created: "إضافة مدير",
  manager_updated: "تعديل مدير",
  manager_renamed: "تغيير اسم مستخدم مدير",
  server_created: "إضافة سيرفر",
  server_state: "تشغيل أو إيقاف سيرفر",
  server_deleted: "حذف سيرفر نهائياً",
  server_synced: "مزامنة سيرفر مع الخادم",
  server_keys_renewed: "توليد مفاتيح جديدة لسيرفر",
  plan_saved: "حفظ خطة",
  settings_saved: "حفظ إعدادات النظام",
  cards_deleted: "حذف كروت منتهية تلقائياً",
  package_saved: "حفظ باقة",
  package_deleted: "حذف باقة",
  subscriber_created: "إضافة مشترك",
  subscriber_saved: "تعديل مشترك",
  subscribers_updated: "تعديل مشتركين أو كروت",
  subscribers_deleted: "حذف مشتركين أو كروت",
  subscribers_disconnected: "فصل جلسات",
  subscribers_stopped: "إيقاف مع فصل الجلسة",
  batch_created: "توليد دفعة كروت",
  batch_deleted: "حذف دفعة كروت",
  design_saved: "حفظ تصميم",
  design_deleted: "حذف تصميم",
  accounts_imported: "استيراد حسابات من RADIUS آخر",
  backup_exported: "تنزيل نسخة احتياطية",
  backup_restored: "استعادة نسخة احتياطية",
  network_backup_exported: "تنزيل نسخة احتياطية للشبكة",
  network_backup_restored: "استعادة نسخة احتياطية للشبكة",
  tables_cleaned: "تنظيف الجداول",
  forward_saved: "إضافة توجيه بورت",
  forward_on: "تشغيل توجيه بورت",
  forward_off: "إيقاف توجيه بورت",
  forward_deleted: "حذف توجيه بورت",
  service_restarted: "إعادة تشغيل خدمة",
  names_scoped: "فصل أسماء المستخدمين لكل شبكة",
  usage_failed: "محاولة خاطئة في صفحة الاستهلاك",
};

export const actionLabel = (action: string) => ACTION_LABEL[action] ?? action;

/** Operations a network's owner sees in his own activity log. */
export const OWNER_ACTIONS = [
  "login",
  "settings_saved",
  "manager_updated",
  "cards_deleted",
  "package_saved",
  "package_deleted",
  "subscriber_created",
  "subscriber_saved",
  "subscribers_updated",
  "subscribers_deleted",
  "subscribers_disconnected",
  "subscribers_stopped",
  "batch_created",
  "batch_deleted",
  "design_saved",
  "design_deleted",
  "accounts_imported",
  "network_backup_exported",
  "network_backup_restored",
] as const;

// ---------------------------------------------------------------------------
// Backup files and accounts brought from another RADIUS system.

export const BACKUP_APP = "karty-online";
export const BACKUP_VERSION = 1;
/** "database": rows of platform_db on the VPS. "panel": the records of an open tab. */
export type BackupKind = "database" | "panel" | "network" | "network-panel";
export type BackupFile = {
  app: string;
  version: number;
  kind: BackupKind;
  exportedAt: string;
  tables: Record<string, unknown[]>;
};

/** Tables of a backup, parents before the rows that point at them. */
export const BACKUP_TABLES = [
  "plans",
  "managers",
  "servers",
  "server_credentials",
  "packages",
  "card_batches",
  "subscribers",
  "card_designs",
  "deleted_servers",
  "settings",
] as const;

/** What one network's own backup holds: its packages, batches, accounts and card designs. */
export const NETWORK_BACKUP_TABLES = ["packages", "card_batches", "subscribers", "card_designs"] as const;
export type NetworkTables = Record<(typeof NETWORK_BACKUP_TABLES)[number], Record<string, unknown>[]>;

/** Usernames of a network's backup that another network already uses; a restore refuses them. */
export function restoreConflicts(usernames: string[], taken: Iterable<string>): string[] {
  const others = new Set(taken);
  return usernames.filter((name) => others.has(name));
}

/**
 * Database rows of a network's backup made ready for one network: every row belongs to
 * `managerId`, takes a fresh number from `ids`, keeps its package and batch through the new
 * numbers, and keeps a router only when it is one of the network's own. Returns the Arabic
 * reason when the file does not hold together.
 */
export function remapNetworkBackup(
  tables: NetworkTables,
  managerId: number,
  ids: { packages: number[]; card_batches: number[]; subscribers: number[]; card_designs: number[] },
  ownServerIds: number[],
): NetworkTables | string {
  const routers = new Set(ownServerIds);
  const router = (value: unknown) => (routers.has(Number(value)) ? Number(value) : null);
  const renumber = (name: keyof NetworkTables) => {
    const map = new Map<number, number>();
    tables[name].forEach((row, i) => map.set(Number(row["id"]), ids[name][i] ?? 0));
    return map;
  };
  if (NETWORK_BACKUP_TABLES.some((name) => ids[name].length < tables[name].length)) {
    return "تعذّر حجز أرقام جديدة لسجلات النسخة.";
  }
  const packages = renumber("packages");
  const batches = renumber("card_batches");
  const subscribers = renumber("subscribers");
  const designs = renumber("card_designs");
  const names = tables.subscribers.map((row) => String(row["username"] ?? ""));
  if (names.some((name) => name === "") || new Set(names).size !== names.length) {
    return "النسخة تالفة: اسم مستخدم فارغ أو مكرر.";
  }
  const missing = "النسخة تالفة: حساب أو دفعة يشير إلى باقة غير موجودة في الملف.";
  const out: NetworkTables = { packages: [], card_batches: [], subscribers: [], card_designs: [] };
  for (const row of tables.packages) {
    out.packages.push({
      ...row,
      id: packages.get(Number(row["id"])),
      manager_id: managerId,
      server_id: row["server_id"] == null ? null : router(row["server_id"]),
    });
  }
  for (const row of tables.card_batches) {
    const pkg = packages.get(Number(row["package_id"]));
    if (pkg === undefined) return missing;
    out.card_batches.push({ ...row, id: batches.get(Number(row["id"])), manager_id: managerId, package_id: pkg });
  }
  for (const row of tables.subscribers) {
    const pkg = packages.get(Number(row["package_id"]));
    const batch = row["batch_id"] == null ? null : batches.get(Number(row["batch_id"]));
    if (pkg === undefined || batch === undefined) return missing;
    out.subscribers.push({
      ...row,
      id: subscribers.get(Number(row["id"])),
      manager_id: managerId,
      package_id: pkg,
      batch_id: batch,
      server_id: row["server_id"] == null ? null : router(row["server_id"]),
    });
  }
  for (const row of tables.card_designs) {
    out.card_designs.push({ ...row, id: designs.get(Number(row["id"])), manager_id: managerId });
  }
  return out;
}

/** The word typed to confirm that a restore replaces every current record. */
export const RESTORE_WORD = "RESTORE";

/** Arabic reason a file cannot be restored here, or null when it is a usable backup. */
export function backupError(file: unknown, kind: BackupKind): string | null {
  if (typeof file !== "object" || file === null) return "الملف ليس نسخة احتياطية من كرتي اونلاين.";
  const backup = file as Partial<BackupFile>;
  if (backup.app !== BACKUP_APP || typeof backup.tables !== "object" || backup.tables === null) {
    return "الملف ليس نسخة احتياطية من كرتي اونلاين.";
  }
  if (backup.version !== BACKUP_VERSION) {
    return `إصدار النسخة (${String(backup.version)}) غير مدعوم في هذه النسخة من المنصة.`;
  }
  if (kind === "network" || kind === "network-panel") {
    if (backup.kind !== kind) return "هذا الملف ليس نسخة احتياطية لشبكة من هذه اللوحة.";
  } else if (backup.kind !== kind) {
    return kind === "database"
      ? "هذه النسخة أُخذت من لوحة غير مربوطة بقاعدة البيانات، ولا تُستعاد على الخادم."
      : "هذه النسخة أُخذت من خادم المنصة، وتُستعاد من لوحة الخادم نفسه.";
  }
  const tables = backup.tables as Record<string, unknown>;
  const needed = kind === "database" ? BACKUP_TABLES : kind === "panel" ? ["plans", "managers"] : NETWORK_BACKUP_TABLES;
  for (const name of needed) {
    if (!Array.isArray(tables[name])) return `النسخة ناقصة: لا يوجد جدول ${name}.`;
  }
  if (
    Object.values(tables).some(
      (rows) =>
        !Array.isArray(rows) || rows.some((row) => typeof row !== "object" || row === null || Array.isArray(row)),
    )
  ) {
    return "النسخة تالفة.";
  }
  return null;
}

export type ImportedAccount = {
  username: string;
  password: string;
  name: string;
  mobile: string;
  /** null takes the end the import form chooses. */
  expiresAt: string | null;
};

/** Cells of a CSV file: quoted cells, doubled quotes, and a comma, semicolon or tab between them. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const head = clean.split(/\r?\n/, 1)[0] ?? "";
  const count = (mark: string) => head.split(mark).length;
  const mark = count("\t") > count(",") ? "\t" : count(";") > count(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i] ?? "";
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === mark) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
}

const RADIUS_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * An end as other systems write it ("Jan 10 2027 14:30:00", "10 Jan 2027", "2027-01-10 14:30"),
 * read on the clock of `timeZone`. null when it is not a date.
 */
export function parseForeignDate(value: string, timeZone: string): string | null {
  const text = value.trim();
  const two = (n: string | number) => String(n).padStart(2, "0");
  let day: string | null = null;
  let clock: string | undefined;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(text);
  const named =
    /^([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4})(?: (\d{1,2}):(\d{2}))?/.exec(text) ??
    /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})(?: (\d{1,2}):(\d{2}))?/.exec(text);
  if (iso) {
    day = `${iso[1]}-${two(iso[2] ?? "")}-${two(iso[3] ?? "")}`;
    if (iso[4] !== undefined) clock = `${two(iso[4])}:${iso[5]}`;
  } else if (named) {
    const monthFirst = /^[A-Za-z]/.test(named[1] ?? "");
    const month = RADIUS_MONTHS.indexOf((monthFirst ? named[1] : named[2])?.toLowerCase() ?? "");
    if (month < 0) return null;
    day = `${named[3]}-${two(month + 1)}-${two((monthFirst ? named[2] : named[1]) ?? "")}`;
    if (named[4] !== undefined) clock = `${two(named[4])}:${named[5]}`;
  }
  if (!day) return null;
  const end = clock ? fromZone(`${day}T${clock}`, timeZone) : day;
  return isExpiry(end) ? end : null;
}

const USERNAME_OK = /^[A-Za-z0-9._@-]{4,10}$/;
const PASSWORD_OK = /^[\x21-\x7e]{2,7}$/;
const HEADS: Record<keyof ImportedAccount, RegExp> = {
  username: /^(user ?name|user|login|اسم المستخدم|المستخدم)$/i,
  password: /^(pass ?word|pass|secret|كلمة المرور|الباسورد)$/i,
  name: /^(name|full ?name|first ?name|الاسم|اسم المشترك)$/i,
  mobile: /^(mobile|phone|الجوال|الهاتف|الموبايل)$/i,
  expiresAt: /^(expir\w*|end|expires? ?(at|on)?|ينتهي في|تاريخ الانتهاء|الانتهاء)$/i,
};

export type ImportResult = { accounts: ImportedAccount[]; skipped: number };

function keepValid(found: ImportedAccount[]): ImportResult {
  const seen = new Set<string>();
  const accounts = found.filter((a) => {
    if (!USERNAME_OK.test(a.username) || !PASSWORD_OK.test(a.password) || seen.has(a.username)) {
      return false;
    }
    seen.add(a.username);
    return true;
  });
  return { accounts, skipped: found.length - accounts.length };
}

/**
 * Accounts of a CSV sheet. With a header row its columns are found by name; without one the
 * first column is the username and the second the password.
 */
export function csvAccounts(rows: string[][], timeZone: string): ImportResult {
  const [head = [], ...rest] = rows;
  const column = (key: keyof ImportedAccount) => head.findIndex((cell) => HEADS[key].test(cell));
  const named = column("username") >= 0;
  const at = {
    username: named ? column("username") : 0,
    password: named ? column("password") : 1,
    name: named ? column("name") : -1,
    mobile: named ? column("mobile") : -1,
    expiresAt: named ? column("expiresAt") : -1,
  };
  const body = named ? rest : rows;
  return keepValid(
    body.map((row) => {
      const cell = (index: number) => (index >= 0 ? (row[index] ?? "") : "");
      const username = cell(at.username);
      return {
        username,
        // A sheet with no password column: cards whose password is their number.
        password: at.password >= 0 ? cell(at.password) : username,
        name: cell(at.name),
        mobile: cell(at.mobile),
        expiresAt: parseForeignDate(cell(at.expiresAt), timeZone),
      };
    }),
  );
}

/** The values of one SQL row "(1,'a','b''c')". */
function sqlTuple(text: string): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? "";
    if (quoted) {
      if (ch === "\\" && i + 1 < text.length) {
        cell += text[i + 1] ?? "";
        i += 1;
      } else if (ch === "'" && text[i + 1] === "'") {
        cell += "'";
        i += 1;
      } else if (ch === "'") quoted = false;
      else cell += ch;
    } else if (ch === "'") quoted = true;
    else if (ch === ",") {
      out.push(cell.trim());
      cell = "";
    } else cell += ch;
  }
  out.push(cell.trim());
  return out;
}

/** Splits "(..),(..)" into its rows, ignoring brackets inside quoted text. */
function sqlRows(values: string): string[] {
  const rows: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i < values.length; i += 1) {
    const ch = values[i];
    if (quoted) {
      if (ch === "\\") i += 1;
      else if (ch === "'" && values[i + 1] === "'") i += 1;
      else if (ch === "'") quoted = false;
    } else if (ch === "'") quoted = true;
    else if (ch === "(") {
      if (depth === 0) start = i + 1;
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) rows.push(values.slice(start, i));
    }
  }
  return rows;
}

const PASSWORD_ATTRIBUTES = ["cleartext-password", "user-password", "password"];
const DEFAULT_RADCHECK = ["id", "username", "attribute", "op", "value"];

/**
 * Accounts of a FreeRADIUS database dump: the radcheck rows of MySQL or PostgreSQL
 * (INSERT statements or a COPY block). Only passwords stored as plain text can be brought over.
 */
export function radiusSqlAccounts(sql: string, timeZone: string): ImportResult {
  const found = new Map<string, ImportedAccount>();
  const hashed = new Set<string>();
  const note = (columns: string[], cells: string[]) => {
    const cell = (name: string) => cells[columns.indexOf(name)] ?? "";
    const username = cell("username");
    const attribute = cell("attribute").toLowerCase();
    if (!username) return;
    const account = found.get(username) ?? {
      username,
      password: "",
      name: "",
      mobile: "",
      expiresAt: null,
    };
    if (PASSWORD_ATTRIBUTES.includes(attribute)) account.password = cell("value");
    else if (attribute.endsWith("-password")) hashed.add(username);
    if (attribute === "expiration") account.expiresAt = parseForeignDate(cell("value"), timeZone);
    found.set(username, account);
  };
  const names = (list: string | undefined) =>
    list ? list.split(",").map((c) => c.replace(/[`"\s]/g, "").toLowerCase()) : DEFAULT_RADCHECK;
  const insert =
    /INSERT\s+INTO\s+(?:[`"]?\w+[`"]?\.)?[`"]?radcheck[`"]?\s*(?:\(([^)]*)\))?\s*VALUES\s*([\s\S]*?);\s*(?:\r?\n|$)/gi;
  for (const match of sql.matchAll(insert)) {
    const columns = names(match[1]);
    for (const row of sqlRows(match[2] ?? "")) note(columns, sqlTuple(row));
  }
  const copy = /COPY\s+(?:\w+\.)?radcheck\s*\(([^)]*)\)\s+FROM\s+stdin;\r?\n([\s\S]*?)\r?\n\\\./gi;
  for (const match of sql.matchAll(copy)) {
    const columns = names(match[1]);
    for (const line of (match[2] ?? "").split(/\r?\n/)) {
      if (line) note(columns, line.split("\t"));
    }
  }
  const all = [...found.values()];
  const result = keepValid(all.filter((a) => a.password !== ""));
  return {
    accounts: result.accounts,
    skipped: result.skipped + all.filter((a) => a.password === "").length,
  };
}

/** What an import does with each account. `mine` are this network's names, `others` the rest. */
export function importPlan(accounts: ImportedAccount[], mine: Set<string>, others: Set<string>, update: boolean) {
  const plan = { add: [] as ImportedAccount[], update: [] as ImportedAccount[], skipped: 0 };
  for (const account of accounts) {
    if (others.has(account.username)) plan.skipped += 1;
    else if (!mine.has(account.username)) plan.add.push(account);
    else if (update) plan.update.push(account);
    else plan.skipped += 1;
  }
  return plan;
}

export const MAX_IMPORT = 5000;

// ---------------------------------------------------------------------------
// A table's look, chosen by the person using it and kept in their browser.

export type TablePrefs = { hidden: string[]; compact: boolean };
export const DEFAULT_TABLE_PREFS: TablePrefs = { hidden: [], compact: false };

/** Saved choices as text; anything unreadable falls back to showing every column. */
export function readTablePrefs(raw: string | null): TablePrefs {
  if (!raw) return DEFAULT_TABLE_PREFS;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return DEFAULT_TABLE_PREFS;
    const record = value as Record<string, unknown>;
    const hidden = record["hidden"];
    return {
      hidden: Array.isArray(hidden) ? hidden.filter((h): h is string => typeof h === "string") : [],
      compact: record["compact"] === true,
    };
  } catch {
    return DEFAULT_TABLE_PREFS;
  }
}

/** Positions (from 1) of the headings to hide; the select box and the actions column always stay. */
export function hiddenColumns(headers: string[], hidden: string[]): number[] {
  return headers.flatMap((h, i) => (h !== "" && h !== "إجراءات" && hidden.includes(h) ? [i + 1] : []));
}

/** Shows or hides one column; the last visible column cannot be hidden. */
export function toggleColumn(prefs: TablePrefs, header: string, choices: string[]): TablePrefs {
  if (prefs.hidden.includes(header)) return { ...prefs, hidden: prefs.hidden.filter((h) => h !== header) };
  const visible = choices.filter((h) => !prefs.hidden.includes(h));
  if (visible.length <= 1) return prefs;
  return { ...prefs, hidden: [...prefs.hidden, header] };
}

// ---------------------------------------------------------------------------
// Paged tables: a long list is drawn one page at a time.

export const PAGE_SIZE = 50;

/** The rows of one page; a page past the end falls back to the last one. */
export function pageOf<T>(rows: T[], page: number, size = PAGE_SIZE): { rows: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const open = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { rows: rows.slice((open - 1) * size, open * size), page: open, pages };
}

// ---------------------------------------------------------------------------
// A network's licence, its own activity log and the administration's table cleaner.

/** The number shown when the network has none saved yet (records kept in the open tab). */
export const licenseNumber = (manager: Pick<Manager, "id" | "licenseNo">) =>
  manager.licenseNo || `KRT-0000-0000-${String(manager.id).padStart(4, "0")}`;

/** Twelve random hex characters as a licence number: KRT-1A2B-3C4D-5E6F. */
export function formatLicense(hex: string): string {
  const clean = hex
    .toUpperCase()
    .replace(/[^0-9A-F]/g, "")
    .padEnd(12, "0")
    .slice(0, 12);
  return `KRT-${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
}

export type LicenseView = {
  number: string;
  state: RadiusStatus["state"];
  label: string;
  /** Accounts connected at once, 0 when the plan has no limit. */
  limit: number;
  startedAt: string | null;
  expiresAt: string;
  /** Whole days until the last day, never below 0. */
  daysLeft: number;
};

/** What the licence tab of a network's panel shows. */
export function licenseView(
  manager: Manager,
  plan: Pick<Plan, "maxActiveSubscribers"> | undefined,
  status: RadiusStatus,
  today: string,
): LicenseView {
  return {
    number: licenseNumber(manager),
    state: status.state,
    label: status.state === "running" || status.state === "full" ? "فعّالة" : status.label,
    limit: plan?.maxActiveSubscribers ?? 0,
    startedAt: manager.createdAt ?? null,
    expiresAt: manager.expiresAt,
    daysLeft: Math.max(0, daysLeft(manager.expiresAt, today)),
  };
}

/** Who did an operation, as a network's owner reads it: himself, the platform or the system. */
export function activityActor(actor: string, owner: string): string {
  if (actor === "system") return "النظام (تلقائي)";
  return actor === owner ? actor : "إدارة المنصة";
}

export const CLEAN_TASKS = ["sessions", "log", "leftovers"] as const;
export type CleanTask = (typeof CLEAN_TASKS)[number];
export const CLEAN_INFO: Record<CleanTask, { title: string; text: string }> = {
  sessions: {
    title: "الجلسات المنتهية القديمة",
    text: "جلسات أُغلقت قبل المدة المحددة. الجلسات المفتوحة والاستهلاك الحديث لا تُمس.",
  },
  log: { title: "سجلات النظام القديمة", text: "عمليات سجل النظام الأقدم من المدة المحددة." },
  leftovers: {
    title: "بقايا الأسماء المحذوفة",
    text: "جلسات وتفعيل وحسابات RADIUS لأسماء مستخدمين لم تعد موجودة في اللوحة.",
  },
};
export const MIN_CLEAN_DAYS = 7;

/**
 * How FreeRADIUS names an account once it tells networks apart: "<network>/<username>".
 * "/" is never part of a username, so two networks may hold the same name.
 */
export const radiusName = (managerId: number, username: string) => `${managerId}/${username}`;
/** The username inside a FreeRADIUS name (or the name itself when it carries no network). */
export const bareName = (name: string) => name.slice(name.indexOf("/") + 1);

/** A network's own activity log keeps this many of its latest operations. */
export const ACTIVITY_KEEP = 20;

/** Usernames FreeRADIUS still holds rows for although the panel no longer has the account. */
export function orphanNames(inRadius: string[], known: Iterable<string>): string[] {
  const kept = new Set(known);
  return [...new Set(inRadius)].filter((name) => name !== "" && !kept.has(name));
}

/** How long the server has been up: days, hours and minutes, the largest parts first. */
export function uptimeLabel(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days} يوم و${hours} ساعة`;
  if (hours > 0) return `${hours} ساعة و${minutes} دقيقة`;
  return `${minutes} دقيقة`;
}

/**
 * Processor use (0-100) between two readings of the first line of /proc/stat, null when the
 * lines cannot be read. Idle and I/O wait count as free time.
 */
export function cpuUsage(before: string, after: string): number | null {
  const read = (text: string) => {
    const line = /^cpu\s+(.+)$/m.exec(text)?.[1];
    const parts = line?.trim().split(/\s+/).map(Number) ?? [];
    if (parts.length < 4 || parts.some((p) => !Number.isFinite(p))) return null;
    const total = parts.slice(0, 8).reduce((sum, p) => sum + p, 0);
    return { total, idle: (parts[3] ?? 0) + (parts[4] ?? 0) };
  };
  const a = read(before);
  const b = read(after);
  if (!a || !b || b.total <= a.total) return null;
  const busy = 1 - (b.idle - a.idle) / (b.total - a.total);
  return Math.min(100, Math.max(0, Math.round(busy * 100)));
}

/**
 * Old sessions may leave only when nothing is counted from them any more: an account with a
 * connection-time limit is measured from all of its sessions, and one whose first login is not
 * saved yet would start its validity again.
 */
export const sessionsCleanable = (account: { timeMinutes: number; startedAt: string | null }) =>
  account.timeMinutes === 0 && account.startedAt !== null;

// Port forwards of the administration (Winbox from outside) and service restarts.
export const FORWARD_PORT_MIN = 20000;
export const FORWARD_PORT_MAX = 21000;
export type ForwardProtocol = "tcp" | "udp";
export type PortForward = {
  id: number;
  serverId: number;
  protocol: ForwardProtocol;
  /** The port opened on the VPS's public address. */
  externalPort: number;
  /** The router's own port behind the tunnel (Winbox is 8291). */
  internalPort: number;
  enabled: boolean;
  /** Minutes a switched-on forward stays open, 0 until switched off by hand. */
  autoMinutes: number;
  /** UTC second it closes by itself (2026-12-25T21:30:00), null when it has none. */
  expiresAt: string | null;
};
export type ForwardDraft = Pick<PortForward, "serverId" | "protocol" | "internalPort" | "autoMinutes"> & {
  /** 0 lets the server draw a free port. */
  externalPort: number;
};
export const FORWARD_DURATIONS = [
  { minutes: 60, label: "ساعة واحدة" },
  { minutes: 240, label: "4 ساعات" },
  { minutes: 1440, label: "24 ساعة" },
  { minutes: 0, label: "بلا إغلاق تلقائي" },
] as const;

const wholePort = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

/** Why a forward cannot be saved, or null. `taken` are the forwards that already exist. */
export function forwardProblem(draft: ForwardDraft, taken: PortForward[]): string | null {
  if (draft.externalPort !== 0 && !wholePort(draft.externalPort, FORWARD_PORT_MIN, FORWARD_PORT_MAX)) {
    return `البورت الخارجي بين ${FORWARD_PORT_MIN} و${FORWARD_PORT_MAX}.`;
  }
  if (!wholePort(draft.internalPort, 1, 65535)) return "البورت الداخلي بين 1 و65535.";
  if (!wholePort(draft.autoMinutes, 0, 7 * 1440)) return "مدة الإغلاق التلقائي حتى 7 أيام.";
  if (taken.some((f) => f.protocol === draft.protocol && f.externalPort === draft.externalPort)) {
    return "هذا البورت الخارجي مستخدم لتوجيه آخر.";
  }
  return null;
}

/** A free port of the range for this protocol, null when every port is taken. */
export function pickForwardPort(
  protocol: ForwardProtocol,
  taken: PortForward[],
  random: () => number = Math.random,
): number | null {
  const used = new Set(taken.filter((f) => f.protocol === protocol).map((f) => f.externalPort));
  const free: number[] = [];
  for (let port = FORWARD_PORT_MIN; port <= FORWARD_PORT_MAX; port += 1) if (!used.has(port)) free.push(port);
  return free[Math.min(free.length - 1, Math.floor(random() * free.length))] ?? null;
}

/** When a forward switched on now closes by itself. */
export const forwardExpiry = (autoMinutes: number, now: number): string | null =>
  autoMinutes > 0 ? new Date(now + autoMinutes * 60_000).toISOString().slice(0, 19) : null;

export type ForwardState = "open" | "off" | "expired";
export function forwardState(forward: Pick<PortForward, "enabled" | "expiresAt">, now: number): ForwardState {
  if (!forward.enabled) return "off";
  return forward.expiresAt !== null && Date.parse(`${forward.expiresAt}Z`) <= now ? "expired" : "open";
}
export const FORWARD_STATE_LABEL: Record<ForwardState, string> = {
  open: "مفتوح",
  off: "موقوف",
  expired: "أُغلق تلقائياً",
};

/** Services the administration may restart from the panel, and never stop. */
export const RESTART_UNITS = ["freeradius", "xl2tpd", "ipsec", "caddy"] as const;
export type RestartUnit = (typeof RESTART_UNITS)[number];
export const RESTART_NOTE: Record<RestartUnit, string> = {
  freeradius: "يتوقف قبول الدخول الجديد لثوانٍ؛ الجلسات المفتوحة تبقى.",
  xl2tpd: "ينقطع نفق كل الراوترات لثوانٍ ثم يعود وحده.",
  ipsec: "ينقطع نفق كل الراوترات لثوانٍ ثم يعود وحده.",
  caddy: "يتوقف فتح الموقع واللوحات لثوانٍ، ثم حدّث الصفحة.",
};

export const RESTORE_GROUPS = ["subscribers", "cards", "packages", "servers", "managers", "designs"] as const;
export type RestoreGroup = (typeof RESTORE_GROUPS)[number];
export type RestoreOptions = { clear: boolean; keep: RestoreGroup[] };
export const DEFAULT_RESTORE: RestoreOptions = { clear: true, keep: [] };
/** Preserved groups ignore incoming rows; merge keeps current records on key conflicts. */
export function combineBackupTables(current: BackupFile["tables"], incoming: BackupFile["tables"], options: RestoreOptions): BackupFile["tables"] {
  const result: BackupFile["tables"] = {};
  const group = (table: string): RestoreGroup | undefined => ({ packages: "packages", servers: "servers", server_credentials: "servers", deleted_servers: "servers", managers: "managers", plans: "managers", card_designs: "designs", card_batches: "cards" } as Record<string, RestoreGroup>)[table];
  const rowKey = (table: string, row: Record<string, unknown>) => String(row[table === "server_credentials" ? "server_id" : table === "deleted_servers" ? "record_id" : "id"] ?? "settings");
  for (const table of new Set([...Object.keys(current), ...Object.keys(incoming)])) {
    const old = (current[table] ?? []) as Record<string, unknown>[];
    const added = (incoming[table] ?? []) as Record<string, unknown>[];
    const collect = (before: Record<string, unknown>[], after: Record<string, unknown>[], keep: boolean) => {
      if (keep) return before;
      if (options.clear) return after;
      const keys = new Set(before.map((row) => rowKey(table, row)));
      return [...before, ...after.filter((row) => !keys.has(rowKey(table, row)))];
    };
    if (table === "subscribers") {
      const card = (row: Record<string, unknown>) => (row["batch_id"] ?? row["batchId"]) != null;
      result[table] = [
        ...collect(old.filter((r) => !card(r)), added.filter((r) => !card(r)), options.keep.includes("subscribers")),
        ...collect(old.filter(card), added.filter(card), options.keep.includes("cards")),
      ];
    } else result[table] = collect(old, added, options.keep.includes(group(table) as RestoreGroup));
  }
  return result;
}
export type SavedBackup = { id: string; createdAt: string; bytes: number; records: number; safety: boolean; kind: string };
export type BackupCatalogueResult = { ok: true; items: SavedBackup[]; json?: string } | { ok: false; error: string };
