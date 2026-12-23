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
};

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
};

/** Labels the platform itself uses; a network can never take one. */
export const RESERVED_SUBDOMAINS = [
  "www",
  "vpn",
  "api",
  "admin",
  "app",
  "panel",
  "mail",
  "radius",
  "ns1",
  "ns2",
];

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

/** Run on the VPS so Caddy serves the network's address with its own certificate. */
export const subdomainCommand = (label: string) => `sudo karty-add-subdomain ${label}`;

/** The signed-in account. A manager belongs to one network and its address. */
export type SessionUser =
  | { role: "admin"; username: string }
  | { role: "manager"; username: string; managerId: number; subdomain: string };

export type AppPath = "/login" | "/dashboard" | "/customers";

const PUBLIC_PATHS = ["/", "/login", "/usage"];
/** Pages of a network's own panel. */
const MANAGER_PATHS = [
  "/customers",
  "/subscribers",
  "/packages",
  "/cards",
  "/nas",
  "/designs",
  "/print",
];

/**
 * Where a visitor is sent instead of `path`, or null when the page may open.
 * `guarded` is true when accounts are checked against platform_db.
 */
export function accessRedirect(visit: {
  guarded: boolean;
  user: SessionUser | null;
  label: string | null;
  path: string;
}): AppPath | null {
  const path = visit.path.length > 1 ? visit.path.replace(/\/+$/, "") : visit.path;
  const home: AppPath | null = !visit.user
    ? null
    : visit.user.role === "admin"
      ? "/dashboard"
      : "/customers";
  // A network's own address never shows the platform's home page.
  if (path === "/") return visit.label ? (home ?? "/login") : null;
  if (!visit.guarded) return null;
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

/** "3:05:00" for a count of seconds, hours first. */
export function clockLabel(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(whole / 3600)}:${two(Math.floor((whole % 3600) / 60))}:${two(whole % 60)}`;
}

const EXPIRY = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
/** An end is a day ("2027-01-10", works through that day) or a minute ("2027-01-10T14:30"), UTC. */
export const isExpiry = (value: string) => EXPIRY.test(value) && Number.isFinite(expiryMs(value));

/** The current minute, UTC: "2026-12-23T11:51". */
export function isoNow(now: Date = new Date()): string {
  return now.toISOString().slice(0, 16);
}

/** The instant an account stops working. */
export function expiryMs(expiresAt: string): number {
  return expiresAt.length === 10 ? toMs(expiresAt) + DAY : Date.parse(`${expiresAt}:00Z`);
}

const stampMs = (now: string) => (now.length === 10 ? toMs(now) : Date.parse(`${now}:00Z`));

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
export function timeLeft(
  pkg: Pick<Package, "timeMinutes"> | undefined,
  usedSeconds: number,
): number | null {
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
      reason: "أوقفت الإدارة ريديس هذه الشبكة يدوياً.",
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
      reason: `وصل عدد المشتركين النشطين إلى ${activeSubscribers} من ${plan.maxActiveSubscribers} في خطة «${plan.name}». المشتركون الحاليون يكملون، ولا يُقبل مشترك جديد حتى ترقية الخطة أو نقص العدد.`,
    };
  }
  return { state: "running", label: "يعمل", reason: "ريديس هذه الشبكة يعمل بشكل طبيعي." };
}

/** New subscribers are refused once a network reaches its plan limit. */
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
    active: stats.active,
    online: stats.online,
    status: radiusStatus(manager, plan, stats.active, today),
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
      (list) =>
        `/ip firewall filter add chain=forward action=drop src-address-list="${list}" comment="${TAG}"`,
    ),
    `# --- RADIUS for PPP and Hotspot ---`,
    `/ppp aaa set use-radius=yes accounting=yes interim-update=${link.interim}`,
    `/ip hotspot profile set [find name!=0] login-by=http-pap,http-chap,cookie,mac-cookie,https nas-port-type=wireless-802.11 use-radius=yes radius-accounting=yes radius-interim-update=${link.interim}`,
    `/radius incoming set accept=yes port=${link.coaPort}`,
    `/radius add service=ppp,hotspot protocol=udp address=${link.radiusIp} src-address=${server.ip} secret="${cred.radiusSecret}" timeout=3s disabled=no comment="${TAG}"`,
    `# --- limited API account, reachable only from the platform inside the tunnel ---`,
    `/user group add name=${API_GROUP} policy=api,read,write,test,!local,!telnet,!ssh,!ftp,!reboot,!policy,!winbox,!password,!web,!sniff,!sensitive,!romon`,
    `/user add name="${cred.apiUser}" password="${cred.apiPassword}" group=${API_GROUP} address=${link.radiusIp}/32 comment="${TAG}"`,
    `/ip service set [find name=api] port=${server.apiPort} address=${link.radiusIp}/32 disabled=no`,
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
  /** Mbps, 0 means no speed limit. */
  downMbps: number;
  upMbps: number;
  /** Validity: length of one subscription period, in minutes (a month is 30 days). */
  validMinutes: number;
  /** Time: minutes of connection the subscriber may use in total, 0 means no time limit. */
  timeMinutes: number;
  /** The only router (NAS) the package works on, or null for every router of the network. */
  serverId: number | null;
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
  /** Router the subscriber is connected through now, null when offline. */
  onlineServerId: number | null;
  ip: string | null;
  usedBytes: number;
  /** Connection time FreeRADIUS has recorded, in seconds. */
  usedSeconds: number;
  /** ISO date of the first connection, null when never connected. */
  firstUsedAt: string | null;
};

export type SubscriberState = "online" | "offline" | "expired" | "suspended";

export const SUBSCRIBER_STATE_LABEL: Record<SubscriberState, string> = {
  online: "متصل",
  offline: "غير متصل",
  expired: "منتهي",
  suspended: "موقوف",
};

type Standing = Pick<Subscriber, "suspended" | "expiresAt" | "onlineServerId">;

export function subscriberState(s: Standing, today: string): SubscriberState {
  if (s.suspended) return "suspended";
  if (isExpired(s.expiresAt, today)) return "expired";
  return s.onlineServerId === null ? "offline" : "online";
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

/** A renewal adds one package period after the current end, or after now when it already ended. */
export function renewedExpiry(expiresAt: string, minutes: number, now: string): string {
  const from = Math.max(expiryMs(expiresAt), stampMs(now));
  return new Date(from + minutes * 60_000).toISOString().slice(0, 16);
}

export type SubscriberDraft = Pick<
  Subscriber,
  | "username"
  | "password"
  | "firstName"
  | "sessions"
  | "mac"
  | "expiresAt"
  | "packageId"
  | "serverId"
  | "staticIp"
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
  if (!/^[A-Za-z0-9._@-]{3,32}$/.test(draft.username)) {
    return "اسم المستخدم من 3 إلى 32 حرفاً إنجليزياً أو رقماً، ويُسمح بـ . _ - @ فقط.";
  }
  if (taken.includes(draft.username)) return "اسم المستخدم مستخدم لمشترك آخر.";
  if (!/^[\x21-\x7e]{4,64}$/.test(draft.password)) {
    return "كلمة المرور من 4 إلى 64 حرفاً إنجليزياً أو رقماً أو رمزاً، بلا مسافات.";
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

export function packageError(pkg: Omit<Package, "id" | "managerId">): string | null {
  if (!pkg.name.trim()) return "اكتب اسم الباقة.";
  const whole = (n: number) => Number.isInteger(n) && n >= 0;
  if (!whole(pkg.downMbps) || !whole(pkg.upMbps) || pkg.downMbps > 10000 || pkg.upMbps > 10000) {
    return "السرعة رقم صحيح بالميجابت، و0 يعني بلا حد.";
  }
  if (
    !Number.isInteger(pkg.validMinutes) ||
    pkg.validMinutes < 1 ||
    pkg.validMinutes > MAX_PACKAGE_MINUTES
  ) {
    return "الصلاحية من دقيقة واحدة إلى 10 سنوات.";
  }
  if (
    !Number.isInteger(pkg.timeMinutes) ||
    pkg.timeMinutes < 0 ||
    pkg.timeMinutes > MAX_PACKAGE_MINUTES
  ) {
    return "الوقت رقم صحيح، و0 يعني بلا حد للوقت.";
  }
  if (!(pkg.price >= 0)) return "السعر لا يكون سالباً.";
  return null;
}

/** "بلا حد" or "40 ساعة": the connection time a package allows. */
export const timeLabel = (minutes: number) => (minutes === 0 ? "بلا حد" : durationLabel(minutes));

/** "5M / 2M" as the subscriber sees it: download first. */
export function speedLabel(pkg: Pick<Package, "downMbps" | "upMbps">): string {
  if (pkg.downMbps === 0 && pkg.upMbps === 0) return "بلا حد";
  return `${pkg.downMbps}M / ${pkg.upMbps}M`;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return bytes > 0 ? `${Math.ceil(bytes / 1024)} KB` : "0";
}

export type RadiusRow = { attribute: string; op: string; value: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * FreeRADIUS refuses logins from this moment on and ends an open session at it. It reads the
 * value in its server's own clock, so `offsetMinutes` is how far that clock is ahead of UTC.
 */
export function radiusExpiration(expiresAt: string, offsetMinutes = 0): string {
  const local = new Date(expiryMs(expiresAt) + offsetMinutes * 60_000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${MONTHS[local.getUTCMonth()] ?? "Jan"} ${two(local.getUTCDate())} ${local.getUTCFullYear()} ${two(local.getUTCHours())}:${two(local.getUTCMinutes())}:00`;
}

/**
 * What FreeRADIUS checks (radcheck) and sends back (radreply) for one subscriber.
 * `routerIps` are the tunnel addresses of the routers the subscriber may use; a
 * subscriber never gets in through another network's router.
 */
export function radiusRows(
  sub: Pick<Subscriber, "password" | "sessions" | "mac" | "expiresAt" | "suspended" | "service"> &
    Partial<Pick<Subscriber, "staticIp">>,
  pkg: (Pick<Package, "downMbps" | "upMbps"> & Partial<Pick<Package, "timeMinutes">>) | undefined,
  network: Pick<Manager, "expiresAt" | "suspended">,
  routerIps: string[],
  /** Minutes the FreeRADIUS server's clock is ahead of UTC at a given instant. */
  offsetAt: (ms: number) => number = () => 0,
): { check: RadiusRow[]; reply: RadiusRow[] } {
  const end =
    expiryMs(sub.expiresAt) < expiryMs(network.expiresAt) ? sub.expiresAt : network.expiresAt;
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
  } else if (routerIps.length > 1) {
    const any = routerIps.map((ip) => ip.replace(/\./g, "[.]")).join("|");
    check.push({ attribute: "NAS-IP-Address", op: "=~", value: `^(${any})$` });
  }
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
  if (sub.staticIp) reply.push({ attribute: "Framed-IP-Address", op: ":=", value: sub.staticIp });
  if (pkg && (pkg.downMbps > 0 || pkg.upMbps > 0)) {
    // MikroTik reads rx/tx from the router's side: upload first, then download.
    reply.push({
      attribute: "Mikrotik-Rate-Limit",
      op: ":=",
      value: `${pkg.upMbps}M/${pkg.downMbps}M`,
    });
  }
  return { check, reply };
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
  return servers
    .filter((s) => s.state !== "موقوف" && (only === null || s.id === only))
    .map((s) => s.ip);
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
  expiresAt: string;
};

export const MAX_BATCH_CARDS = 1000;

/** Arabic reason a batch cannot be generated, or null. */
export function batchError(
  input: BatchInput,
  packages: Pick<Package, "id">[],
  servers: Pick<Server, "id">[],
): string | null {
  const whole = (n: number, min: number, max: number) =>
    Number.isInteger(n) && n >= min && n <= max;
  if (!input.name.trim()) return "اكتب اسم الدفعة.";
  if (!packages.some((p) => p.id === input.packageId)) return "اختر باقة الكروت.";
  if (input.serverId !== null && !servers.some((s) => s.id === input.serverId)) {
    return "السيرفر المختار ليس من سيرفرات هذه الشبكة.";
  }
  if (!whole(input.count, 1, MAX_BATCH_CARDS))
    return `عدد الكروت من 1 إلى ${MAX_BATCH_CARDS} في الدفعة.`;
  if (!whole(input.sessions, 1, 50)) return "عدد الاتصالات من 1 إلى 50.";
  if (!(input.price >= 0)) return "السعر لا يكون سالباً.";
  if (!/^[A-Za-z0-9._-]{0,12}$/.test(input.prefix)) {
    return "البادئة حتى 12 حرفاً إنجليزياً أو رقماً، ويُسمح بـ . _ - فقط.";
  }
  if (!whole(input.userLength, 4, 16)) return "طول اسم المستخدم من 4 إلى 16.";
  if (!whole(input.passLength, 4, 16)) return "طول كلمة المرور من 4 إلى 16.";
  // Enough room that cards stay hard to guess and new names are easy to find.
  if (CARD_ALPHABET[input.charset].length ** input.userLength < input.count * 100) {
    return "طول اسم المستخدم قصير لهذا العدد من الكروت. زد الطول أو اختر أحرفاً وأرقاماً.";
  }
  if (input.fixedPassword !== "" && !/^[\x21-\x7e]{4,64}$/.test(input.fixedPassword)) {
    return "الباسورد الثابت من 4 إلى 64 حرفاً إنجليزياً أو رقماً أو رمزاً، بلا مسافات.";
  }
  if (!isExpiry(input.expiresAt)) return "اختر تاريخ انتهاء الكروت.";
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
  const random = (length: number) =>
    Array.from({ length }, () => letters[pick(letters.length)] ?? "0").join("");
  const made = new Set<string>();
  const cards: { username: string; password: string }[] = [];
  // The attempt cap only ends a search that cannot succeed; batchError leaves plenty of room.
  for (let tries = 0; cards.length < input.count && tries < input.count * 50; tries += 1) {
    const username = `${input.prefix}${random(input.userLength)}`;
    if (made.has(username) || taken(username)) continue;
    made.add(username);
    const password = input.samePassword
      ? username
      : input.fixedPassword || random(input.passLength);
    cards.push({ username, password });
  }
  return cards;
}

type Reading = Pick<Subscriber, "usedBytes" | "onlineServerId">;

/** A card counts as used once someone connected with it. */
export const cardUsed = (s: Reading) => s.usedBytes > 0 || s.onlineServerId !== null;

/** Unused cards are stock, not subscribers: they count toward nothing until first used. */
export const countsAsSubscriber = (s: Reading & Pick<Subscriber, "batchId">) =>
  s.batchId === null || cardUsed(s);

export type CardState = "new" | "used" | "expired" | "suspended";

export const CARD_STATE_LABEL: Record<CardState, string> = {
  new: "جديد",
  used: "مستخدم",
  expired: "منتهي",
  suspended: "موقوف",
};

export function cardState(s: Standing & Reading, today: string): CardState {
  if (s.suspended) return "suspended";
  if (isExpired(s.expiresAt, today)) return "expired";
  return cardUsed(s) ? "used" : "new";
}

/** A CSV that Excel opens with Arabic intact: BOM first, every cell quoted. */
export function toCsv(rows: string[][]): string {
  const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
  return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}`;
}

// ---------------------------------------------------------------------------
// Card designs: how a card looks on paper, and how many fit on a printed sheet.

export const DESIGN_FIELDS = [
  "network",
  "package",
  "username",
  "password",
  "price",
  "time",
] as const;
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
  username: "المستخدم",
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
  sheet.landscape
    ? { width: SHEET.height, height: SHEET.width }
    : { width: SHEET.width, height: SHEET.height };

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
export function designError(
  design: Omit<CardDesign, "id" | "createdBy" | "createdAt">,
): string | null {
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
    if (!(at.size >= 3 && at.size <= 40))
      return `حجم خط «${DESIGN_FIELD_LABEL[field]}» من 3 إلى 40.`;
    if (!HEX_COLOR.test(at.color)) return `اختر لون «${DESIGN_FIELD_LABEL[field]}».`;
  }
  return null;
}

/**
 * Cards across and down one A4 sheet: as many as fit, or the count the design asks for
 * when that is fewer.
 */
export function sheetLayout(
  design: Pick<CardDesign, "width" | "height"> & { sheet?: SheetSettings },
) {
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

export const loginMinutes = (minutes: number, remember: boolean) =>
  remember ? 7 * 24 * 60 : Math.max(5, minutes);

/** Open RADIUS sessions include cards and expired accounts until their session closes. */
export function connectedAccounts<T extends Pick<Subscriber, "id" | "onlineServerId">>(
  list: T[],
): T[] {
  return [...new Map(list.filter((s) => s.onlineServerId !== null).map((s) => [s.id, s])).values()];
}

/** One line per card for a plain text file: "username:password", or the name alone when both match. */
export function cardsText(cards: Pick<Subscriber, "username" | "password">[]): string {
  return cards
    .map((c) => (c.password === c.username ? c.username : `${c.username}:${c.password}`))
    .join("\r\n");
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

export type Period = { from: string; to: string };

/** ISO days of the periods the dashboard offers, ending today. */
export function periodDays(kind: "today" | "yesterday" | "week" | "month", today: string): Period {
  if (kind === "yesterday") return { from: addDays(today, -1), to: addDays(today, -1) };
  if (kind === "week") return { from: addDays(today, -6), to: today };
  if (kind === "month") return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: today, to: today };
}

/** Card figures of a period: what was generated and first used in it, and how the stock stands now. */
export function cardPeriodStats(
  cards: (Standing & Reading & Pick<Subscriber, "createdAt" | "firstUsedAt">)[],
  period: Period,
  now: string,
) {
  const inside = (day: string | null) => day !== null && day >= period.from && day <= period.to;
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
function zoneClock(ms: number, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(ms));
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
    return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
  } catch {
    return new Date(ms).toISOString().slice(0, 16);
  }
}

/** An account's end as the platform's own clock shows it, for a date-and-time box. */
export function toZone(expiresAt: string, timeZone: string): string {
  // A day-long end is shown as that day's last minute.
  return zoneClock(expiryMs(expiresAt) - (expiresAt.length === 10 ? 60_000 : 0), timeZone);
}

/** The UTC minute of a date and time typed on the platform's own clock. */
export function fromZone(local: string, timeZone: string): string {
  const guess = Date.parse(`${local}:00Z`);
  const ahead = Date.parse(`${zoneClock(guess, timeZone)}:00Z`) - guess;
  return new Date(guess - ahead).toISOString().slice(0, 16);
}

/** "2027-01-10" for a day-long end, "2027-01-10 14:30" for an exact one, on the platform's clock. */
export function expiryLabel(expiresAt: string, timeZone: string): string {
  return expiresAt.length === 10 ? expiresAt : toZone(expiresAt, timeZone).replace("T", " ");
}
