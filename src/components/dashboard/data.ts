import type { LinkSettings, Manager, Plan, Server, Tunnel } from "./rules";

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

export type Subscriber = {
  name: string;
  username: string;
  ip: string;
  plan: string;
  status: "متصل" | "غير متصل" | "منتهي";
  usage: string;
  expiry: string;
  serverId: number;
};

export const demoSubscribers: Subscriber[] = [
  {
    name: "محمود أحمد",
    username: "mahmoud.ah",
    ip: "10.0.1.24",
    plan: "50 Mbps",
    status: "متصل",
    usage: "24.8 GB",
    expiry: "2026-12-28",
    serverId: 226600001,
  },
  {
    name: "يوسف خالد",
    username: "yousef.kh",
    ip: "10.0.1.38",
    plan: "100 Mbps",
    status: "متصل",
    usage: "62.1 GB",
    expiry: "2027-01-02",
    serverId: 226600001,
  },
  {
    name: "سارة محمد",
    username: "sara.mo",
    ip: "10.0.2.42",
    plan: "50 Mbps",
    status: "غير متصل",
    usage: "18.4 GB",
    expiry: "2026-12-26",
    serverId: 226600002,
  },
  {
    name: "علي إبراهيم",
    username: "ali.ib",
    ip: "10.0.3.56",
    plan: "25 Mbps",
    status: "غير متصل",
    usage: "12.7 GB",
    expiry: "2026-12-30",
    serverId: 226600003,
  },
  {
    name: "نور حسن",
    username: "noor.ha",
    ip: "10.1.1.62",
    plan: "100 Mbps",
    status: "متصل",
    usage: "45.2 GB",
    expiry: "2027-01-11",
    serverId: 226600004,
  },
  {
    name: "هبة سليم",
    username: "heba.sa",
    ip: "10.1.2.17",
    plan: "25 Mbps",
    status: "متصل",
    usage: "9.6 GB",
    expiry: "2026-12-29",
    serverId: 226600005,
  },
  {
    name: "طارق منصور",
    username: "tareq.ma",
    ip: "10.2.1.90",
    plan: "200 Mbps",
    status: "متصل",
    usage: "131.4 GB",
    expiry: "2027-01-05",
    serverId: 226600006,
  },
  {
    name: "ليان عمر",
    username: "layan.om",
    ip: "10.3.1.12",
    plan: "50 Mbps",
    status: "منتهي",
    usage: "30.9 GB",
    expiry: "2026-12-17",
    serverId: 226600007,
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
  interim: "3m",
  defaultTunnel: "l2tp",
  sessionMinutes: 30,
  lockAfterAttempts: 5,
  twoFactor: false,
  backupSchedule: "daily",
  sessionLogDays: 90,
};

export type ServiceKey = "freeradius" | "accounting" | "tunnel";

export const serviceInfo: Record<ServiceKey, { name: string; detail: string }> = {
  freeradius: { name: "خادم FreeRADIUS", detail: "يتحقق من دخول المشتركين (UDP 1812)" },
  accounting: { name: "خادم Accounting", detail: "يسجّل الجلسات والاستهلاك (UDP 1813)" },
  tunnel: { name: "خادم النفق L2TP/IPsec و SSTP", detail: "يربط راوترات MikroTik بالمنصة" },
};

/** Demo readings of the VPS itself. */
export const demoHost = { cpu: 8, ram: 34, disk: 21, rx: 18.2, tx: 6.7, uptime: "12 يوماً" };
