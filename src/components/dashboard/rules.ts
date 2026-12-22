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
  if (visit.user.role === "manager" && path !== "/customers") return "/customers";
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

export function managerSummary(manager: Manager, plans: Plan[], servers: Server[], today: string) {
  const plan = plans.find((p) => p.id === manager.planId);
  const own = servers.filter((s) => s.managerId === manager.id);
  const sum = (pick: (s: Server) => number) => own.reduce((total, s) => total + pick(s), 0);
  const active = sum((s) => s.activeSubscribers);
  return {
    plan,
    servers: own,
    subscribers: sum((s) => s.subscribers),
    active,
    online: sum((s) => s.online),
    status: radiusStatus(manager, plan, active, today),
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

/** Fresh secrets for one router. Call from an event handler, never at module scope. */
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
      ? `/interface l2tp-client add name=${TUNNEL_NAME} connect-to=${link.vpnHost} user="${cred.vpnUser}" password="${cred.vpnPassword}" profile=${PROFILE} use-ipsec=yes ipsec-secret="${link.ipsecSecret}" disabled=no comment="${TAG}"`
      : `/interface sstp-client add name=${TUNNEL_NAME} connect-to=${link.vpnHost}:${link.sstpPort} user="${cred.vpnUser}" password="${cred.vpnPassword}" profile=${PROFILE} disabled=no comment="${TAG}"`;
  return [
    `# --- Karty Online | ${managerName} | ${server.name} (#${server.id}) ---`,
    `# --- RouterOS ${server.routeros} | ${tunnelLabel(server.tunnel)} | tunnel address ${server.ip} ---`,
    `# --- remove old ${TAG} config ---`,
    ...cleanupLines(),
    `# --- tunnel to the platform ---`,
    `/ppp profile add name="${PROFILE}"`,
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
