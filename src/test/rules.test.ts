import { describe, expect, it } from "vitest";
import {
  canAddServer,
  canAddSubscriber,
  generateActivationScript,
  generateCredentials,
  generateRemovalScript,
  nextServerIp,
  radiusStatus,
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
const link = { vpnHost: "vpn.example.com", radiusIp: "10.143.0.1", coaPort: 3799, interim: "3m" };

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

  it("uses L2TP with IPsec and the server's own secrets", () => {
    const script = generateActivationScript(server, "مدير", link, cred);
    expect(script).toContain("/interface l2tp-client add");
    expect(script).toContain(`use-ipsec=yes ipsec-secret="${cred.ipsecSecret}"`);
    expect(script).toContain(`secret="${cred.radiusSecret}"`);
    expect(script).toContain("src-address=10.143.11.2");
  });

  it("uses SSTP on port 443 when chosen", () => {
    const script = generateActivationScript({ ...server, tunnel: "sstp" }, "مدير", link, cred);
    expect(script).toContain(
      "/interface sstp-client add name=KartyCloud connect-to=vpn.example.com:443",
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
