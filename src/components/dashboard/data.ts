import { activatedExpiry, defaultDesign } from "./rules";
import type {
  CardBatch,
  DeletedServer,
  LogEntry,
  CardDesign,
  LinkSettings,
  Manager,
  Package,
  Plan,
  Server,
  Subscriber,
  Tunnel,
} from "./rules";

// Demo records only. Nothing here comes from a real router or database.

export const demoPlans: Plan[] = [
  { id: "basic", name: "أساسية", maxActiveSubscribers: 300, maxServers: 2, blockNewAtLimit: true },
  {
    id: "pro",
    name: "احترافية",
    maxActiveSubscribers: 1000,
    maxServers: 5,
    blockNewAtLimit: true,
  },
  {
    id: "business",
    name: "أعمال",
    maxActiveSubscribers: 5000,
    maxServers: 20,
    blockNewAtLimit: true,
  },
];

export const demoManagers: Manager[] = [
  {
    id: 1,
    name: "مصعب رياض",
    username: "mosab",
    network: "شبكة الرياض",
    subdomain: "riyadh",
    planId: "pro",
    expiresAt: "2027-03-01",
    suspended: false,
  },
  {
    id: 2,
    name: "أحمد الخطيب",
    username: "ahmad",
    network: "شبكة الأفق",
    subdomain: "ofoq",
    planId: "basic",
    expiresAt: "2027-01-20",
    suspended: false,
  },
  {
    id: 3,
    name: "خالد محمود",
    username: "khaled",
    network: "سكاي لينك",
    subdomain: "skylink",
    planId: "business",
    expiresAt: "2026-12-26",
    suspended: false,
  },
  {
    id: 4,
    name: "رامي يوسف",
    username: "rami",
    network: "شبكة النور",
    subdomain: "alnoor",
    planId: "basic",
    expiresAt: "2026-12-18",
    suspended: false,
  },
];

const base = {
  apiEnabled: true,
  snmpEnabled: false,
  snmpCommunity: "",
  synced: true,
  syncError: "",
  createdBy: "admin",
  state: "مقبول",
  routeros: "v7",
  tunnel: "l2tp",
} as const;

export const demoServers: Server[] = [
  {
    ...base,
    id: 226600001,
    name: "server-main-1",
    ip: "10.143.11.25",
    managerId: 1,
    routeros: "v6",
    tunnel: "sstp",
    model: "CCR1036",
    subscribers: 214,
    activeSubscribers: 96,
    online: 41,
    apiConnected: true,
    ping: 97,
    loss: 0,
    cpu: 22,
    ram: 38,
    disk: 14,
    rx: 86.4,
    tx: 12.1,
    apiPort: 29434,
  },
  {
    ...base,
    id: 226600002,
    name: "server-east-2",
    ip: "10.143.11.26",
    managerId: 1,
    model: "RB4011",
    subscribers: 131,
    activeSubscribers: 52,
    online: 19,
    apiConnected: true,
    ping: 75,
    loss: 0,
    cpu: 11,
    ram: 27,
    disk: 9,
    rx: 34.9,
    tx: 5.3,
    apiPort: 41822,
  },
  {
    ...base,
    id: 226600003,
    name: "server-extra-3",
    ip: "10.143.11.27",
    managerId: 1,
    model: "hEX S",
    subscribers: 88,
    activeSubscribers: 19,
    online: 0,
    apiConnected: false,
    ping: null,
    loss: 100,
    cpu: 0,
    ram: 0,
    disk: 0,
    rx: 0,
    tx: 0,
    apiPort: 42023,
  },
  {
    ...base,
    id: 226600004,
    name: "ofoq-center-1",
    ip: "10.143.11.28",
    managerId: 2,
    model: "CCR2004",
    subscribers: 402,
    activeSubscribers: 188,
    online: 64,
    apiConnected: true,
    ping: 58,
    loss: 0,
    cpu: 47,
    ram: 61,
    disk: 22,
    rx: 142.7,
    tx: 21.6,
    apiPort: 35516,
  },
  {
    ...base,
    id: 226600005,
    name: "ofoq-north-2",
    ip: "10.143.11.29",
    managerId: 2,
    routeros: "v6",
    model: "RB1100AHx4",
    subscribers: 207,
    activeSubscribers: 112,
    online: 37,
    apiConnected: true,
    ping: 152,
    loss: 2,
    cpu: 71,
    ram: 58,
    disk: 31,
    rx: 77.2,
    tx: 9.8,
    apiPort: 51037,
  },
  {
    ...base,
    id: 226600006,
    name: "skylink-core-1",
    ip: "10.143.11.30",
    managerId: 3,
    model: "CCR2116",
    subscribers: 1864,
    activeSubscribers: 1322,
    online: 518,
    apiConnected: true,
    ping: 44,
    loss: 0,
    cpu: 33,
    ram: 49,
    disk: 18,
    rx: 612.5,
    tx: 88.4,
    apiPort: 16952,
  },
  {
    ...base,
    id: 226600007,
    name: "noor-main-1",
    ip: "10.143.11.31",
    managerId: 4,
    routeros: "v6",
    model: "RB3011",
    subscribers: 143,
    activeSubscribers: 71,
    online: 0,
    apiConnected: true,
    ping: 88,
    loss: 0,
    cpu: 6,
    ram: 24,
    disk: 12,
    rx: 0.4,
    tx: 0.1,
    apiPort: 59614,
  },
];

export const demoPackages: Package[] = [
  { id: 1, managerId: 1, name: "منزلي 10 ميجا", downMbps: 10, upMbps: 2, validMinutes: 43200, timeMinutes: 0, serverId: null, idleMinutes: 0, price: 50 },
  { id: 2, managerId: 1, name: "منزلي 25 ميجا", downMbps: 25, upMbps: 5, validMinutes: 43200, timeMinutes: 0, serverId: null, idleMinutes: 0, price: 90 },
  { id: 3, managerId: 2, name: "شهري 8 ميجا", downMbps: 8, upMbps: 2, validMinutes: 43200, timeMinutes: 0, serverId: null, idleMinutes: 0, price: 40 },
  { id: 4, managerId: 3, name: "أعمال 50 ميجا", downMbps: 50, upMbps: 10, validMinutes: 43200, timeMinutes: 0, serverId: null, idleMinutes: 0, price: 180 },
  { id: 5, managerId: 4, name: "اقتصادي 5 ميجا", downMbps: 5, upMbps: 1, validMinutes: 43200, timeMinutes: 0, serverId: null, idleMinutes: 0, price: 30 },
  { id: 6, managerId: 1, name: "كرت 5 ساعات", downMbps: 4, upMbps: 1, validMinutes: 10080, timeMinutes: 300, serverId: null, idleMinutes: 0, price: 3 },
];

type Seed = [
  managerId: number,
  packageId: number,
  serverId: number | null,
  service: Subscriber["service"],
  username: string,
  name: string,
  expiresAt: string,
  online: number | null,
  usedGb: number,
];

const seeds: Seed[] = [
  [1, 1, null, "pppoe", "mahmoud.ah", "محمود أحمد", "2027-01-18", 226600001, 24.8],
  [1, 2, null, "pppoe", "yousef.kh", "يوسف خالد", "2027-01-02", 226600001, 62.1],
  [1, 1, 226600002, "hotspot", "sara.mo", "سارة محمد", "2026-12-26", null, 18.4],
  [1, 1, null, "any", "ali.ib", "علي إبراهيم", "2026-12-10", null, 12.7],
  [1, 2, null, "pppoe", "omar.sa", "عمر سالم", "2027-02-01", 226600002, 40.3],
  [2, 3, null, "pppoe", "noor.ha", "نور حسن", "2027-01-11", 226600004, 45.2],
  [2, 3, 226600005, "hotspot", "heba.sa", "هبة سليم", "2026-12-29", 226600005, 9.6],
  [2, 3, null, "pppoe", "fadi.na", "فادي ناصر", "2026-12-01", null, 5.1],
  [3, 4, null, "pppoe", "tareq.ma", "طارق منصور", "2027-01-05", 226600006, 131.4],
  [3, 4, null, "pppoe", "rana.yo", "رنا يوسف", "2027-03-15", null, 77.9],
  [4, 5, null, "hotspot", "layan.om", "ليان عمر", "2026-12-17", null, 30.9],
  [4, 5, null, "any", "samer.ad", "سامر عادل", "2027-01-09", null, 2.2],
];

const people: Subscriber[] = seeds.map(
  ([managerId, packageId, serverId, service, username, name, expiresAt, online, usedGb], i) => ({
    id: i + 1,
    managerId,
    packageId,
    serverId,
    service,
    username,
    password: `pass${1000 + i * 37}`,
    firstName: name.split(" ")[0] ?? name,
    lastName: name.split(" ").slice(1).join(" "),
    sessions: 1,
    mac: "",
    expiresAt,
    suspended: false,
    mobile: "",
    address: "",
    notes: "",
    staticIp: "",
    createdAt: `2026-12-${String(10 + i).padStart(2, "0")}`,
    batchId: null,
    lockMac: false,
    firstUse: false,
    startedAt: null,
    onlineServerId: online,
    ip: online === null ? null : `10.${managerId}.1.${20 + i}`,
    usedBytes: Math.round(usedGb * 1024 ** 3),
    usedSeconds: Math.round(usedGb * 5400),
    firstUsedAt: usedGb > 0 ? `2026-12-${String(10 + i).padStart(2, "0")}` : null,
  }),
);

export const demoBatches: CardBatch[] = [
  { id: 1, managerId: 1, name: "كروت الكافيه", packageId: 6, price: 3, createdAt: "2026-12-15" },
];

// [username, password, router it is connected through, GB used]
const cardSeeds: [string, string, number | null, number][] = [
  ["k48213907", "5521", 226600001, 0.6],
  ["k70395412", "8830", null, 1.9],
  ["k15520873", "2217", null, 0.2],
  ["k93318640", "6094", null, 0],
  ["k26674159", "3348", null, 0],
  ["k81102936", "7715", null, 0],
  ["k54490721", "1962", null, 0],
  ["k37765208", "4401", null, 0],
];

// The café cards start their 7 days at the first login; unused ones may be activated until spring.
const demoCards: Subscriber[] = cardSeeds.map(([username, password, online, usedGb], i) => {
  const startedAt = usedGb > 0 || online !== null ? `2026-12-${20 + i}T09:${14 + i}:3${i}` : null;
  return {
  id: 101 + i,
  managerId: 1,
  packageId: 6,
  serverId: null,
  service: "hotspot",
  username,
  password,
  firstName: "كروت الكافيه",
  lastName: "",
  sessions: 1,
  mac: "",
  expiresAt: startedAt ? activatedExpiry(startedAt, 10_080) : "2027-03-31",
  suspended: false,
  mobile: "",
  address: "",
  notes: "",
  staticIp: "",
  createdAt: "2026-12-15",
  batchId: 1,
  lockMac: false,
  firstUse: true,
  startedAt,
  onlineServerId: online,
  ip: online === null ? null : `10.1.2.${40 + i}`,
  usedBytes: Math.round(usedGb * 1024 ** 3),
  usedSeconds: Math.round(usedGb * 7200),
  firstUsedAt: usedGb > 0 || online !== null ? `2026-12-${20 + i}` : null,
  };
});

export const demoSubscribers: Subscriber[] = [...people, ...demoCards];

const cafeDesign = defaultDesign(1);
export const demoDesigns: CardDesign[] = [
  { ...cafeDesign, id: 1, name: "كرت الكافيه", createdBy: "admin", createdAt: "2026-12-16" },
  {
    ...cafeDesign,
    id: 2,
    name: "كرت صغير فاتح",
    width: 50,
    height: 30,
    background: "#f1f5f9",
    labels: false,
    fields: {
      network: { show: true, x: 50, y: 16, size: 12, color: "#0f766e" },
      package: { show: false, x: 50, y: 32, size: 9, color: "#334155" },
      username: { show: true, x: 50, y: 45, size: 17, color: "#0f172a" },
      password: { show: true, x: 50, y: 68, size: 13, color: "#334155" },
      price: { show: true, x: 22, y: 89, size: 9, color: "#0f766e" },
      time: { show: true, x: 78, y: 89, size: 9, color: "#0f766e" },
    },
    createdBy: "admin",
    createdAt: "2026-12-18",
  },
];

export type PlatformSettings = LinkSettings & {
  platformName: string;
  domain: string;
  vpsIp: string;
  timezone: string;
  defaultTunnel: Tunnel;
  sessionMinutes: number;
  lockAfterAttempts: number;
  twoFactor: boolean;
  backupSchedule: string;
  sessionLogDays: number;
};

export const demoSettings: PlatformSettings = {
  platformName: "كرتي اونلاين",
  domain: "karty.tech",
  vpsIp: "191.45.12.60",
  timezone: "Asia/Hebron",
  vpnHost: "vpn.karty.tech",
  sstpPort: 4443,
  ipsecSecret: "",
  radiusIp: "10.143.0.1",
  coaPort: 3799,
  interim: "1m",
  defaultTunnel: "l2tp",
  sessionMinutes: 30,
  lockAfterAttempts: 5,
  twoFactor: false,
  backupSchedule: "daily",
  sessionLogDays: 90,
};

export type ServiceKey =
  | "freeradius"
  | "accounting"
  | "tunnel"
  | "ipsec"
  | "database"
  | "web"
  | "caddy";
export const SERVICE_KEYS: ServiceKey[] = [
  "freeradius",
  "accounting",
  "tunnel",
  "ipsec",
  "database",
  "web",
  "caddy",
];

export const serviceInfo: Record<ServiceKey, { name: string; detail: string }> = {
  freeradius: { name: "خادم FreeRADIUS", detail: "يتحقق من دخول المشتركين (UDP 1812)" },
  accounting: { name: "خادم Accounting", detail: "يسجّل الجلسات والاستهلاك (UDP 1813)" },
  tunnel: { name: "خادم النفق L2TP", detail: "يربط راوترات MikroTik بالمنصة (xl2tpd)" },
  ipsec: { name: "تشفير IPsec", detail: "يشفّر نفق كل راوتر (strongSwan)" },
  database: { name: "قاعدة البيانات", detail: "PostgreSQL: سجلات المنصة والريديس" },
  web: { name: "واجهة المنصة", detail: "الموقع ولوحات التحكم (karty-web)" },
  caddy: { name: "خادم الويب Caddy", detail: "يستقبل الزوار ويجدّد شهادات HTTPS" },
};

/** Demo readings of the VPS itself. */
export const demoHost = {
  cpu: 8,
  cores: 2,
  load: [0.16, 0.21, 0.18] as [number, number, number],
  ram: 34,
  ramUsedBytes: 1.36 * 1024 ** 3,
  ramTotalBytes: 4 * 1024 ** 3,
  disk: 21,
  diskUsedBytes: 16.8 * 1024 ** 3,
  diskTotalBytes: 80 * 1024 ** 3,
  uptimeSeconds: 12 * 86_400 + 5 * 3600,
};

export const demoDeletedServers: DeletedServer[] = [
  {
    id: 226599998,
    name: "noor-old-branch",
    ip: "10.143.11.24",
    managerName: "رامي يوسف",
    deletedBy: "admin",
    deletedAt: "2026-12-12",
  },
];

export const demoLog: LogEntry[] = [
  { id: 3, at: "2026-12-22T16:40:12", actor: "admin", action: "batch_created", target: "شبكة الرياض" },
  { id: 2, at: "2026-12-22T09:05:48", actor: "admin", action: "server_created", target: "noor-main-1" },
  { id: 1, at: "2026-12-12T11:22:03", actor: "admin", action: "server_deleted", target: "noor-old-branch" },
];
