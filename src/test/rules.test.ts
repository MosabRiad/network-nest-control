import { describe, expect, it } from "vitest";
import {
  accessRedirect,
  canAddServer,
  canAddSubscriber,
  generateActivationScript,
  generateCredentials,
  generateRemovalScript,
  generateVpsCommands,
  nextServerIp,
  radiusStatus,
  subdomainError,
  subdomainFromHost,
  type Manager,
  type Plan,
  type Server,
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
