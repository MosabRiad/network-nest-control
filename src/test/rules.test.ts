import { describe, expect, it } from "vitest";
import {
  accessRedirect,
  allowedRouterIps,
  canAddServer,
  canAddSubscriber,
  generateActivationScript,
  generateCredentials,
  generateRemovalScript,
  generateVpsCommands,
  nextServerIp,
  radiusStatus,
  macMatches,
  managerSummary,
  normalizeMac,
  radiusRows,
  renewedExpiry,
  subdomainError,
  subdomainFromHost,
  subscriberError,
  subscriberStats,
  toCsv,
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

  it("gives each server its own tunnel address", () => {
    expect(nextServerIp([server])).toBe("10.143.11.3");
  });
});

describe("MikroTik script", () => {
  const cred = generateCredentials();

  it("uses L2TP with the server's IPsec key and the router's own secrets", () => {
    const script = generateActivationScript(server, "مدير", link, cred);
    expect(script).toContain("/interface l2tp-client add");
    expect(script).toContain('use-ipsec=yes ipsec-secret="shared-ipsec-key"');
    expect(script).toContain(`user="${cred.vpnUser}" password="${cred.vpnPassword}"`);
    expect(script).toContain(`secret="${cred.radiusSecret}"`);
    expect(script).toContain("src-address=10.143.11.2");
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
    const go = (path: string) => accessRedirect({ guarded: true, user: m, label: "riyadh", path });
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
  const visit = (path: string, user: typeof admin | typeof manager | null, label: string | null) =>
    accessRedirect({ guarded: true, user, label, path });

  it("shows the introduction page on the main domain to everyone", () => {
    expect(visit("/", null, null)).toBeNull();
    expect(visit("/", admin, null)).toBeNull();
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
    for (const path of ["/dashboard", "/managers", "/servers", "/plans", "/settings", "/monitor"]) {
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
    onlineServerId: null,
    ip: null,
    usedBytes: 0,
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
    expect(summary.active).toBe(3);
    expect(summary.online).toBe(1);
  });

  it("stops new subscribers at the plan limit while the network keeps running", () => {
    const small = { ...plan, maxActiveSubscribers: 3 };
    expect(managerSummary(manager, [small], [server], list, today).status.state).toBe("full");
  });

  it("renews from the current end date, or from today when already expired", () => {
    expect(renewedExpiry("2027-01-10", 30, today)).toBe("2027-02-09");
    expect(renewedExpiry("2026-11-01", 30, today)).toBe("2027-01-21");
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
      { attribute: "Expiration", op: ":=", value: "Jan 11 2027" },
      { attribute: "NAS-IP-Address", op: "==", value: "10.143.11.2" },
      { attribute: "Service-Type", op: "==", value: "Framed-User" },
      { attribute: "Calling-Station-Id", op: "==", value: "AA:BB:CC:DD:EE:FF" },
    ]);
    // MikroTik wants upload first, then download.
    expect(rows.reply).toEqual([{ attribute: "Mikrotik-Rate-Limit", op: ":=", value: "2M/10M" }]);
  });

  it("ends every subscriber with the network's own account and rejects a stopped one", () => {
    const network = { expiresAt: "2026-12-31", suspended: false };
    const early = radiusRows(sub({}), undefined, network, ["10.143.11.2", "10.143.11.3"]);
    expect(early.check).toContainEqual({ attribute: "Expiration", op: ":=", value: "Jan 01 2027" });
    expect(early.check).toContainEqual({
      attribute: "NAS-IP-Address",
      op: "=~",
      value: "^(10[.]143[.]11[.]2|10[.]143[.]11[.]3)$",
    });
    expect(early.reply).toEqual([]);
    const reject = { attribute: "Auth-Type", op: ":=", value: "Reject" };
    expect(early.check).not.toContainEqual(reject);
    expect(radiusRows(sub({ suspended: true }), undefined, network, ["10.143.11.2"]).check).toContainEqual(reject);
    expect(
      radiusRows(sub({}), undefined, { ...network, suspended: true }, ["10.143.11.2"]).check,
    ).toContainEqual(reject);
    // No router of his own network: he never gets in through another network's router.
    expect(radiusRows(sub({}), undefined, network, []).check).toContainEqual(reject);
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

  it("exports a sheet Excel reads, with quotes kept inside cells", () => {
    expect(toCsv([["الاسم", 'a "b"'], ["x,y", "1"]])).toBe('\uFEFF"الاسم","a ""b"""\r\n"x,y","1"');
  });
});
