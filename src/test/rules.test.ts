import { describe, expect, it } from "vitest";
import {
  accessRedirect,
  idleExpired,
  isAdminHost,
  allowedRouterIps,
  batchError,
  canAddServer,
  serverLimitError,
  canAddSubscriber,
  cardFace,
  cardState,
  countsAsSubscriber,
  defaultDesign,
  designError,
  generateActivationScript,
  generateCards,
  generateCredentials,
  generateRemovalScript,
  generateVpsCommands,
  nextServerIp,
  radiusStatus,
  macMatches,
  managerSummary,
  normalizeMac,
  packageError,
  radiusRows,
  renewalPreview,
  renewedExpiry,
  routerGroup,
  sheetLayout,
  sheetPages,
  subdomainError,
  subdomainFromHost,
  subscriberError,
  subscriberStats,
  toCsv,
  type BatchInput,
  type Manager,
  type Plan,
  type Server,
  type Subscriber,
} from "@/components/dashboard/rules";

const plan: Plan = {
  id: "p",
  name: "أساسية",
  maxActiveSubscribers: 300,
  maxServers: 2,
  blockNewAtLimit: true,
};
const manager: Manager = {
  id: 1,
  name: "مدير",
  username: "m",
  network: "شبكة",
  subdomain: "riyadh",
  planId: "p",
  expiresAt: "2026-12-31",
  suspended: false,
};
const server: Server = {
  id: 226600001,
  name: "server-1",
  ip: "10.143.11.2",
  managerId: 1,
  routeros: "v6",
  tunnel: "l2tp",
  model: "RB4011",
  subscribers: 0,
  activeSubscribers: 0,
  online: 0,
  apiConnected: false,
  state: "بانتظار الربط",
  ping: null,
  loss: 100,
  createdBy: "admin",
  cpu: 0,
  ram: 0,
  disk: 0,
  rx: 0,
  tx: 0,
  apiPort: 29434,
  apiEnabled: true,
  snmpEnabled: false,
  snmpCommunity: "",
  synced: false,
  syncError: "",
};
const link = {
  vpnHost: "vpn.example.com",
  sstpPort: 4443,
  ipsecSecret: "shared-ipsec-key",
  radiusIp: "10.143.0.1",
  coaPort: 3799,
  interim: "3m",
};

describe("subscriber limit", () => {
  it("refuses new subscribers once the network reaches its plan limit", () => {
    expect(canAddSubscriber(plan, 299)).toBe(true);
    expect(canAddSubscriber(plan, 300)).toBe(false);
  });

  it("keeps RADIUS running for current subscribers at the limit", () => {
    expect(radiusStatus(manager, plan, 299, "2026-12-22").state).toBe("running");
    expect(radiusStatus(manager, plan, 300, "2026-12-22").state).toBe("full");
  });

  it("treats a limit of 0 as unlimited", () => {
    expect(canAddSubscriber({ ...plan, maxActiveSubscribers: 0 }, 100000)).toBe(true);
  });
});

describe("manager expiry", () => {
  it("works through the expiry day and stops the day after", () => {
    expect(radiusStatus(manager, plan, 10, "2026-12-31").state).toBe("running");
    expect(radiusStatus(manager, plan, 10, "2027-01-01").state).toBe("expired");
  });

  it("stops when the administration suspends the manager", () => {
    expect(radiusStatus({ ...manager, suspended: true }, plan, 10, "2026-12-22").state).toBe(
      "suspended",
    );
  });
});

describe("servers", () => {
  it("allows servers only up to the plan's server limit", () => {
    expect(canAddServer(manager, plan, [server])).toBe(true);
    expect(canAddServer(manager, plan, [server, { ...server, id: 2 }])).toBe(false);
  });

  it("does not count another manager's servers", () => {
    const others = [
      { ...server, managerId: 2 },
      { ...server, id: 2, managerId: 2 },
    ];
    expect(canAddServer(manager, plan, others)).toBe(true);
  });

  it("lets the administration pass the plan's server limit when it confirms", () => {
    const full = [server, { ...server, id: 2 }];
    expect(serverLimitError(manager, plan, full, false)).toContain("الحد الأقصى للسيرفرات");
    expect(serverLimitError(manager, plan, full, true)).toBeNull();
    expect(serverLimitError(manager, plan, [server], false)).toBeNull();
  });

  it("gives each server its own tunnel address", () => {
    expect(nextServerIp([server])).toBe("10.143.11.3");
  });
});

describe("MikroTik script", () => {
  const cred = generateCredentials();

  it("uses L2TP with the server's IPsec key and the router's own secrets", () => {
    const script = generateActivationScript(server, "مدير", link, cred);
    expect(script).toContain("/interface l2tp-client add");
    expect(script).toContain("allow=mschap2");
    expect(script).toContain('use-ipsec=yes ipsec-secret="shared-ipsec-key"');
    expect(script).toContain(`user="${cred.vpnUser}" password="${cred.vpnPassword}"`);
    expect(script).toContain(`secret="${cred.radiusSecret}"`);
    expect(script).toContain("src-address=10.143.11.2");
  });

  it("sets the 2048-bit IPsec group the server requires, for L2TP only", () => {
    const l2tp = generateActivationScript(server, "مدير", link, cred);
    expect(l2tp).toContain("/ip ipsec proposal set [find default=yes]");
    expect(l2tp).toContain("pfs-group=modp2048");
    expect(l2tp.indexOf("pfs-group=modp2048")).toBeLessThan(l2tp.indexOf("l2tp-client add"));
    const sstp = generateActivationScript({ ...server, tunnel: "sstp" }, "مدير", link, cred);
    expect(sstp).not.toContain("ipsec proposal");
  });

  it("shows the same keys in the router script and the VPS command", () => {
    const script = generateActivationScript(server, "مدير", link, cred);
    const commands = generateVpsCommands(server, cred);
    for (const secret of [cred.vpnUser, cred.vpnPassword, cred.radiusSecret]) {
      expect(script).toContain(secret);
      expect(commands).toContain(secret);
    }
  });

  it("uses SSTP on the configured port, away from the website's 443", () => {
    const script = generateActivationScript({ ...server, tunnel: "sstp" }, "مدير", link, cred);
    expect(script).toContain(
      "/interface sstp-client add name=KartyCloud connect-to=vpn.example.com:4443",
    );
    expect(script).not.toContain("l2tp-client add");
  });

  it("limits the API account and port to the platform address inside the tunnel", () => {
    const script = generateActivationScript(server, "مدير", link, cred);
    expect(script).toContain("address=10.143.0.1/32 comment=");
    expect(script).toContain("/ip service set [find name=api] port=29434 address=10.143.0.1/32");
    expect(script).not.toContain("group=full");
  });

  it("generates different secrets for each server", () => {
    expect(generateCredentials().radiusSecret).not.toBe(cred.radiusSecret);
  });

  it("removal script deletes the platform config and adds nothing", () => {
    const script = generateRemovalScript(server, "مدير");
    expect(script).toContain('/radius remove [find comment="KARTY_RADIUS"]');
    expect(script).not.toContain(" add ");
  });
});

describe("VPS commands", () => {
  it("registers the router with the same credentials as its script", () => {
    const cred = generateCredentials();
    const commands = generateVpsCommands(server, cred);
    expect(commands).toContain(
      `sudo karty-add-router 'server-1' '10.143.11.2' '${cred.vpnUser}' '${cred.vpnPassword}' '${cred.radiusSecret}'`,
    );
  });
});

describe("network subdomain", () => {
  const other: Manager = { ...manager, id: 2, subdomain: "ofoq" };

  it("accepts a free, valid label", () => {
    expect(subdomainError("skylink", [manager, other])).toBeNull();
  });

  it("refuses a label another network uses, but lets a network keep its own", () => {
    expect(subdomainError("ofoq", [manager, other], 1)).not.toBeNull();
    expect(subdomainError("riyadh", [manager, other], 1)).toBeNull();
  });

  it("refuses names reserved for the platform", () => {
    for (const label of ["www", "vpn", "api", "admin"]) {
      expect(subdomainError(label, [])).not.toBeNull();
    }
  });

  it("refuses invalid labels", () => {
    for (const label of ["ab", "-net", "net-", "my net", "شبكة", "a.b"]) {
      expect(subdomainError(label, [])).not.toBeNull();
    }
  });

  it("reads the network from the opened address", () => {
    expect(subdomainFromHost("riyadh.karty.tech", "karty.tech")).toBe("riyadh");
    expect(subdomainFromHost("Riyadh.karty.tech:443", "karty.tech")).toBe("riyadh");
  });

  it("treats the platform's own addresses as no network", () => {
    for (const host of ["karty.tech", "www.karty.tech", "vpn.karty.tech", "a.b.karty.tech"]) {
      expect(subdomainFromHost(host, "karty.tech")).toBeNull();
    }
    expect(subdomainFromHost("riyadh.other.com", "karty.tech")).toBeNull();
  });
});

describe("accessRedirect", () => {
  it("opens the subscribers and packages pages of his network to a manager, nothing of the administration", () => {
    const m = { role: "manager", username: "mosab", managerId: 1, subdomain: "riyadh" } as const;
    const go = (path: string) => accessRedirect({ guarded: true, user: m, label: "riyadh", admin: false, path });
    expect(go("/subscribers")).toBeNull();
    expect(go("/packages")).toBeNull();
    expect(go("/managers")).toBe("/customers");
    expect(go("/plans")).toBe("/customers");
  });

  const admin = { role: "admin", username: "admin" } as const;
  const manager = {
    role: "manager",
    username: "mosab",
    managerId: 1,
    subdomain: "riyadh",
  } as const;
  // Without a network label the visit is to the administration's address, unless `onAdmin` is false.
  const visit = (
    path: string,
    user: typeof admin | typeof manager | null,
    label: string | null,
    onAdmin = label === null,
  ) => accessRedirect({ guarded: true, user, label, admin: onAdmin, path });

  it("shows the introduction page on the main domain to everyone", () => {
    expect(visit("/", null, null, false)).toBeNull();
    expect(visit("/usage", null, null, false)).toBeNull();
  });

  it("has no sign-in on the main domain: every other page goes back to the introduction", () => {
    for (const path of ["/login", "/dashboard", "/managers", "/customers", "/settings"]) {
      expect(visit(path, null, null, false)).toBe("/");
    }
  });

  it("opens the administration's own address on its login page or its panel", () => {
    expect(visit("/", null, null)).toBe("/login");
    expect(visit("/", admin, null)).toBe("/dashboard");
    expect(visit("/login", null, null)).toBeNull();
    expect(visit("/login", admin, null)).toBe("/dashboard");
    expect(isAdminHost("admin.karty.tech", "karty.tech")).toBe(true);
    expect(isAdminHost("karty.tech", "karty.tech")).toBe(false);
    expect(isAdminHost("riyadh.karty.tech", "karty.tech")).toBe(false);
    expect(subdomainFromHost("admin.karty.tech", "karty.tech")).toBeNull();
  });

  it("signs an account out after one hour without activity, not before", () => {
    const start = 1_800_000_000_000;
    expect(idleExpired(start, start + 59 * 60_000)).toBe(false);
    expect(idleExpired(start, start + 60 * 60_000)).toBe(true);
  });

  it("opens a network's own address on its login page, never the introduction", () => {
    expect(visit("/", null, "riyadh")).toBe("/login");
    expect(visit("/", manager, "riyadh")).toBe("/customers");
  });

  it("sends visitors who are not signed in to the login page", () => {
    for (const path of ["/dashboard", "/managers", "/managers/3", "/servers", "/settings"]) {
      expect(visit(path, null, null)).toBe("/login");
    }
    expect(visit("/customers", null, "riyadh")).toBe("/login");
  });

  it("keeps the usage check and the login page open without an account", () => {
    expect(visit("/usage", null, null)).toBeNull();
    expect(visit("/login", null, "riyadh")).toBeNull();
  });

  it("lets a manager open his network's panel only", () => {
    expect(visit("/customers", manager, "riyadh")).toBeNull();
    expect(visit("/settings", manager, "riyadh")).toBeNull();
    for (const path of ["/dashboard", "/managers", "/servers", "/plans", "/monitor"]) {
      expect(visit(path, manager, "riyadh")).toBe("/customers");
    }
  });

  it("lets the administration open every page and skips the login page once signed in", () => {
    expect(visit("/managers/", admin, null)).toBeNull();
    expect(visit("/settings", admin, null)).toBeNull();
    expect(visit("/login", admin, null)).toBe("/dashboard");
    expect(visit("/login", manager, "riyadh")).toBe("/customers");
  });
});

describe("network subscribers", () => {
  const today = "2026-12-22";
  const sub = (patch: Partial<Subscriber>): Subscriber => ({
    id: 1,
    managerId: 1,
    packageId: 1,
    serverId: null,
    service: "any",
    username: "user1",
    password: "secret1",
    firstName: "أحمد",
    lastName: "",
    sessions: 1,
    mac: "",
    expiresAt: "2027-01-10",
    suspended: false,
    mobile: "",
    address: "",
    notes: "",
    staticIp: "",
    createdAt: "2026-12-01",
    batchId: null,
    lockMac: false,
    firstUse: false,
    startedAt: null,
    onlineServerId: null,
    ip: null,
    usedBytes: 0,
    usedSeconds: 0,
    firstUsedAt: null,
    ...patch,
  });
  const list = [
    sub({ id: 1, onlineServerId: 226600001 }),
    sub({ id: 2 }),
    sub({ id: 3, expiresAt: "2026-12-21" }),
    sub({ id: 4, expiresAt: today }),
    sub({ id: 5, suspended: true }),
    sub({ id: 6, managerId: 2, onlineServerId: 9 }),
  ];

  it("counts the six figures of a network's panel", () => {
    expect(subscriberStats(list.filter((s) => s.managerId === 1), today)).toEqual({
      total: 5,
      online: 1,
      activeOffline: 2,
      active: 3,
      expired: 1,
      expiringToday: 1,
    });
  });

  it("counts each network from its own subscribers only", () => {
    const summary = managerSummary(manager, [plan], [server], list, today);
    expect(summary.subscribers).toBe(5);
    // The plan's limit counts who is connected now; three accounts may connect.
    expect(summary.active).toBe(1);
    expect(summary.working).toBe(3);
    expect(summary.online).toBe(1);
  });

  it("stops new subscribers at the plan limit while the network keeps running", () => {
    const small = { ...plan, maxActiveSubscribers: 1 };
    expect(managerSummary(manager, [small], [server], list, today).status.state).toBe("full");
  });

  it("renews from the current end date, or from today when already expired", () => {
    // 30 days after the end of the last valid day, to the minute.
    expect(renewedExpiry("2027-01-10", 30 * 1440, today)).toBe("2027-02-10T00:00");
    // Already ended: the new period starts now, not at the old end.
    expect(renewedExpiry("2026-11-01", 30 * 1440, "2026-12-22T09:15")).toBe("2027-01-21T09:15");
    expect(renewedExpiry("2026-12-22T10:00", 90, "2026-12-22T09:15")).toBe("2026-12-22T11:30");
  });

  it("refuses a duplicate username, a bad password and a package of another network", () => {
    const draft = sub({});
    const ok = () => subscriberError(draft, [], [{ id: 1 }], [{ id: 226600001 }]);
    expect(ok()).toBeNull();
    expect(subscriberError(draft, ["user1"], [{ id: 1 }], [])).toContain("مستخدم لمشترك آخر");
    expect(subscriberError(sub({ password: "a b" }), [], [{ id: 1 }], [])).toContain("كلمة المرور");
    expect(subscriberError(draft, [], [{ id: 2 }], [])).toContain("باقة");
    expect(subscriberError(sub({ serverId: 5 }), [], [{ id: 1 }], [{ id: 226600001 }])).toContain(
      "السيرفر",
    );
  });

  it("reads a MAC address in any spelling and searches it whole, by start or by end", () => {
    expect(normalizeMac("aa-bb-cc-dd-ee-ff")).toBe("AA:BB:CC:DD:EE:FF");
    expect(normalizeMac("aabb.ccdd.eeff")).toBe("AA:BB:CC:DD:EE:FF");
    expect(normalizeMac("not a mac")).toBe("");
    expect(macMatches("AA:BB:CC:DD:EE:FF", "aa:bb", "starts")).toBe(true);
    expect(macMatches("AA:BB:CC:DD:EE:FF", "EE:FF", "ends")).toBe(true);
    expect(macMatches("AA:BB:CC:DD:EE:FF", "AA:BB", "full")).toBe(false);
    expect(macMatches("", "AA", "starts")).toBe(false);
    expect(macMatches("", "", "full")).toBe(true);
  });

  it("writes password, device count, end date and speed for FreeRADIUS", () => {
    const rows = radiusRows(
      sub({ sessions: 2, service: "pppoe", mac: "AA:BB:CC:DD:EE:FF" }),
      { downMbps: 10, upMbps: 2 },
      { expiresAt: "2027-06-01", suspended: false },
      ["10.143.11.2"],
    );
    expect(rows.check).toEqual([
      { attribute: "Cleartext-Password", op: ":=", value: "secret1" },
      { attribute: "Simultaneous-Use", op: ":=", value: "2" },
      { attribute: "Expiration", op: ":=", value: "Jan 11 2027 00:00:00" },
      { attribute: "NAS-IP-Address", op: "==", value: "10.143.11.2" },
      { attribute: "Service-Type", op: "==", value: "Framed-User" },
      { attribute: "Calling-Station-Id", op: "==", value: "AA:BB:CC:DD:EE:FF" },
    ]);
    // MikroTik wants upload first, then download.
    expect(rows.reply.filter((r) => r.attribute !== "Acct-Interim-Interval")).toEqual([{ attribute: "Mikrotik-Rate-Limit", op: ":=", value: "2000k/10000k" }]);
  });

  it("ends every subscriber with the network's own account and rejects a stopped one", () => {
    const network = { expiresAt: "2026-12-31", suspended: false };
    const early = radiusRows(sub({}), undefined, network, ["10.143.11.2", "10.143.11.3"]);
    expect(early.check).toContainEqual({ attribute: "Expiration", op: ":=", value: "Jan 01 2027 00:00:00" });
    // Several routers: no NAS row of his own (FreeRADIUS cannot read a pattern there).
    expect(early.check.some((row) => row.attribute === "NAS-IP-Address")).toBe(false);
    expect(early.group).toBe(routerGroup(["10.143.11.3", "10.143.11.2"]).name);
    expect(early.reply).toEqual([{ attribute: "Acct-Interim-Interval", op: ":=", value: "60" }]);
    const reject = { attribute: "Auth-Type", op: ":=", value: "Reject" };
    expect(early.check).not.toContainEqual(reject);
    expect(radiusRows(sub({ suspended: true }), undefined, network, ["10.143.11.2"]).check).toContainEqual(reject);
    expect(
      radiusRows(sub({}), undefined, { ...network, suspended: true }, ["10.143.11.2"]).check,
    ).toContainEqual(reject);
    // No router of his own network: he never gets in through another network's router.
    expect(radiusRows(sub({}), undefined, network, []).check).toContainEqual(reject);
  });

  it("limits a network with several routers by a group that refuses every other router", () => {
    const group = routerGroup(["10.143.11.3", "10.143.11.2", "10.143.11.2"]);
    expect(group.check).toEqual([
      { attribute: "NAS-IP-Address", op: "!=", value: "10.143.11.2" },
      { attribute: "NAS-IP-Address", op: "!=", value: "10.143.11.3" },
      { attribute: "Auth-Type", op: ":=", value: "Reject" },
    ]);
    // The same routers give the same group in any order; other routers give another one.
    expect(group.name).toMatch(/^karty-nas-[0-9a-f]{16}$/);
    expect(routerGroup(["10.143.11.2", "10.143.11.3"]).name).toBe(group.name);
    expect(routerGroup(["10.143.11.2", "10.143.11.4"]).name).not.toBe(group.name);
    const network = { expiresAt: "2027-06-01", suspended: false };
    // One router stays a plain row and needs no group.
    const single = radiusRows(sub({}), undefined, network, ["10.143.11.2"]);
    expect(single.group).toBeNull();
    expect(single.check).toContainEqual({ attribute: "NAS-IP-Address", op: "==", value: "10.143.11.2" });
  });

  it("uses the network idle policy rather than the package setting", () => {
    const network = { expiresAt: "2027-06-01", suspended: false };
    const idle = radiusRows(sub({}), { downMbps: 0, upMbps: 0, idleMinutes: 8 }, { ...network, idleMinutes: 3 }, ["10.143.11.2"]);
    expect(idle.reply).toContainEqual({ attribute: "Idle-Timeout", op: ":=", value: "180" });
    const never = radiusRows(sub({}), { downMbps: 0, upMbps: 0, idleMinutes: 8 }, { ...network, idleMinutes: 0 }, ["10.143.11.2"]);
    expect(never.reply.some((row) => row.attribute === "Idle-Timeout")).toBe(false);
  });

  it("shows a renewal's start, end and added period before it is confirmed", () => {
    expect(renewalPreview("2027-01-10", 30 * 1440, "2026-12-22T09:15")).toEqual({
      from: "2027-01-11T00:00",
      to: "2027-02-10T00:00",
      minutes: 43_200,
      ended: false,
    });
    expect(renewalPreview("2026-11-01", 60, "2026-12-22T09:15")).toEqual({
      from: "2026-12-22T09:15",
      to: "2026-12-22T10:15",
      minutes: 60,
      ended: true,
    });
  });

  it("lets a subscriber in through his fixed router, or every working router of the network", () => {
    const routers = [
      { id: 1, ip: "10.143.11.2", state: "مقبول" as const },
      { id: 2, ip: "10.143.11.3", state: "موقوف" as const },
      { id: 3, ip: "10.143.11.4", state: "بانتظار الربط" as const },
    ];
    expect(allowedRouterIps({ serverId: null }, routers)).toEqual(["10.143.11.2", "10.143.11.4"]);
    expect(allowedRouterIps({ serverId: 1 }, routers)).toEqual(["10.143.11.2"]);
    expect(allowedRouterIps({ serverId: 2 }, routers)).toEqual([]);
  });

  it("limits a package's connection time and ties it to one router when asked", () => {
    const base = {
      name: "كرت",
      downMbps: 4,
      upMbps: 1,
      validMinutes: 7 * 1440,
      timeMinutes: 300,
      serverId: null,
      idleMinutes: 0,
      price: 3,
    };
    expect(packageError(base)).toBeNull();
    expect(packageError({ ...base, downMbps: 0.512, upMbps: 0.256 })).toBeNull();
    expect(packageError({ ...base, downMbps: -0.001 })).not.toBeNull();
    expect(packageError({ ...base, downMbps: Number.NaN })).not.toBeNull();
    expect(packageError({ ...base, idleMinutes: 1441 })).toContain("عدم الاستخدام");
    expect(packageError({ ...base, timeMinutes: -1 })).toContain("الوقت");
    expect(packageError({ ...base, timeMinutes: 1.5 })).toContain("الوقت");
    expect(packageError({ ...base, validMinutes: 0 })).toContain("الصلاحية");
    const network = { expiresAt: "2027-06-01", suspended: false };
    const timed = radiusRows(sub({}), base, network, ["10.143.11.2"]);
    // 5 hours of connection, counted by FreeRADIUS in seconds.
    expect(timed.check).toContainEqual({ attribute: "Max-All-Session", op: ":=", value: "18000" });
    const open = radiusRows(sub({}), { ...base, timeMinutes: 0 }, network, ["10.143.11.2"]);
    expect(open.check.some((row) => row.attribute === "Max-All-Session")).toBe(false);
    const routers = [
      { id: 1, ip: "10.143.11.2", state: "مقبول" as const },
      { id: 3, ip: "10.143.11.4", state: "مقبول" as const },
    ];
    expect(allowedRouterIps({ serverId: null }, routers, { serverId: 3 })).toEqual(["10.143.11.4"]);
    // The subscriber's own router wins over his package's.
    expect(allowedRouterIps({ serverId: 1 }, routers, { serverId: 3 })).toEqual(["10.143.11.2"]);
    expect(allowedRouterIps({ serverId: null }, routers, { serverId: null })).toHaveLength(2);
  });

  it("exports a sheet Excel reads, with quotes kept inside cells", () => {
    expect(toCsv([["الاسم", 'a "b"'], ["x,y", "1"]])).toBe('\uFEFF"الاسم","a ""b"""\r\n"x,y","1"');
  });
});

describe("card batches", () => {
  const input: BatchInput = {
    managerId: 1,
    name: "كروت الكافيه",
    packageId: 1,
    serverId: null,
    service: "hotspot",
    price: 3,
    sessions: 1,
    count: 50,
    prefix: "k",
    userLength: 8,
    passLength: 4,
    charset: "digits",
    samePassword: false,
    fixedPassword: "",
    lockMac: false,
    firstUse: false,
    expiresAt: "2027-03-31",
  };
  // A fixed sequence instead of chance, so the test reads the same every run.
  const counter = () => {
    let seed = 12345;
    return (below: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * below);
    };
  };

  it("refuses a batch without a name, package, valid count or enough room for its names", () => {
    const packages = [{ id: 1 }];
    expect(batchError(input, packages, [])).toBeNull();
    expect(batchError({ ...input, name: " " }, packages, [])).toContain("اسم الدفعة");
    expect(batchError({ ...input, packageId: 9 }, packages, [])).toContain("باقة");
    expect(batchError({ ...input, count: 0 }, packages, [])).toContain("عدد الكروت");
    expect(batchError({ ...input, count: 1001 }, packages, [])).toContain("عدد الكروت");
    expect(batchError({ ...input, serverId: 5 }, packages, [{ id: 1 }])).toContain("السيرفر");
    expect(batchError({ ...input, prefix: "ك" }, packages, [])).toContain("البادئة");
    // 4 digits give 10,000 names: too few to keep 500 cards hard to guess.
    expect(batchError({ ...input, userLength: 4, count: 500 }, packages, [])).toContain("قصير");
    expect(batchError({ ...input, userLength: 4, count: 500, charset: "mixed" }, packages, [])).toBeNull();
    expect(batchError({ ...input, fixedPassword: "ab" }, packages, [])).toBeNull();
  });

  it("generates the asked number of different cards with the prefix and lengths", () => {
    const cards = generateCards(input, () => false, counter());
    expect(cards).toHaveLength(50);
    expect(new Set(cards.map((c) => c.username)).size).toBe(50);
    for (const card of cards) {
      expect(card.username).toMatch(/^k\d{8}$/);
      expect(card.password).toMatch(/^\d{4}$/);
    }
  });

  it("skips usernames another account already holds", () => {
    const first = generateCards({ ...input, count: 5 }, () => false, counter());
    const held = new Set(first.map((c) => c.username));
    const next = generateCards({ ...input, count: 5 }, (name) => held.has(name), counter());
    expect(next).toHaveLength(5);
    expect(next.some((c) => held.has(c.username))).toBe(false);
  });

  it("uses the username as password, or one fixed password, when asked", () => {
    const same = generateCards({ ...input, count: 3, samePassword: true }, () => false, counter());
    expect(same.every((c) => c.password === c.username)).toBe(true);
    const fixed = generateCards({ ...input, count: 3, fixedPassword: "wifi2027" }, () => false, counter());
    expect(fixed.every((c) => c.password === "wifi2027")).toBe(true);
  });

  it("counts a card as a subscriber only once someone connected with it", () => {
    const card = { batchId: 1, usedBytes: 0, onlineServerId: null, suspended: false, expiresAt: "2027-03-31" };
    expect(countsAsSubscriber(card)).toBe(false);
    expect(countsAsSubscriber({ ...card, usedBytes: 2048 })).toBe(true);
    expect(countsAsSubscriber({ ...card, onlineServerId: 226600001 })).toBe(true);
    expect(countsAsSubscriber({ ...card, batchId: null })).toBe(true);
    expect(cardState(card, "2026-12-22")).toBe("new");
    expect(cardState({ ...card, usedBytes: 2048 }, "2026-12-22")).toBe("used");
    expect(cardState({ ...card, usedBytes: 2048 }, "2027-04-01")).toBe("expired");
    expect(cardState({ ...card, suspended: true }, "2026-12-22")).toBe("suspended");
  });

  it("lets a network's manager open his cards and NAS pages", () => {
    const manager = { role: "manager" as const, username: "m", managerId: 1, subdomain: "riyadh" };
    for (const path of ["/cards", "/nas"]) {
      expect(accessRedirect({ guarded: true, user: manager, label: "riyadh", admin: false, path })).toBeNull();
      expect(accessRedirect({ guarded: true, user: null, label: "riyadh", admin: false, path })).toBe("/login");
    }
  });
});

describe("card designs and printing", () => {
  const design = { ...defaultDesign(1), name: "كرت الكافيه" };

  it("fits whole cards on an A4 sheet inside its margins", () => {
    expect(sheetLayout({ width: 70, height: 40 })).toEqual({ columns: 2, rows: 6, perPage: 12 });
    expect(sheetLayout({ width: 50, height: 30 })).toEqual({ columns: 3, rows: 8, perPage: 24 });
    expect(sheetLayout({ width: 85, height: 54 })).toEqual({ columns: 2, rows: 5, perPage: 10 });
    // 3 × 70 mm with two gaps is 214 mm: wider than the 194 mm between the margins.
    expect(sheetLayout({ width: 64, height: 40 }).columns).toBe(2);
    expect(sheetLayout({ width: 63, height: 40 }).columns).toBe(3);
  });

  it("splits a batch into sheets without losing or repeating a card", () => {
    const cards = Array.from({ length: 25 }, (_, i) => i);
    const pages = sheetPages(cards, 12);
    expect(pages.map((p) => p.length)).toEqual([12, 12, 1]);
    expect(pages.flat()).toEqual(cards);
    expect(sheetPages(cards, 0)).toEqual([]);
  });

  it("accepts the starting design and refuses one that cannot be printed or used", () => {
    expect(designError(design)).toBeNull();
    expect(designError({ ...design, name: "  " })).toBe("اكتب اسم التصميم.");
    expect(designError({ ...design, width: 195 })).toContain("عرض الكرت");
    expect(designError({ ...design, height: 282 })).toContain("ارتفاع الكرت");
    expect(designError({ ...design, background: "teal" })).toContain("لون خلفية");
    const hidden = { ...design.fields, username: { ...design.fields.username, show: false } };
    expect(designError({ ...design, fields: hidden })).toBe("اسم المستخدم يجب أن يظهر على الكرت.");
    const outside = { ...design.fields, price: { ...design.fields.price, x: 120 } };
    expect(designError({ ...design, fields: outside })).toContain("خارج الكرت");
  });

  it("prints the card's own name, password, price and time", () => {
    const card = { username: "k48213907", password: "5521" };
    const timed = cardFace(card, 3, { name: "كرت 5 ساعات", timeMinutes: 300, validMinutes: 10_080 }, "شبكة الرياض", "₪");
    expect(timed).toEqual({
      network: "شبكة الرياض",
      package: "كرت 5 ساعات",
      username: "k48213907",
      password: "5521",
      price: "3 ₪",
      time: "5 ساعة",
    });
    // A package without a time limit prints how long it is valid; 30 days are a month.
    const monthly = { name: "شهري", timeMinutes: 0, validMinutes: 43_200 };
    expect(cardFace(card, 50, monthly, "x", "").time).toBe("1 شهر");
    expect(cardFace(card, 50, { ...monthly, validMinutes: 7 * 1440 }, "x", "").time).toBe("7 يوم");
    expect(cardFace(card, 50, monthly, "x", "").price).toBe("50");
  });

  it("lets a network's manager open his designs and the print page", () => {
    const manager = { role: "manager" as const, username: "m", managerId: 1, subdomain: "riyadh" };
    for (const path of ["/designs", "/print"]) {
      expect(accessRedirect({ guarded: true, user: manager, label: "riyadh", admin: false, path })).toBeNull();
      expect(accessRedirect({ guarded: true, user: null, label: "riyadh", admin: false, path })).toBe("/login");
    }
  });
});
