// Optional integration against the isolated PostgreSQL test database; never a production DB.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

type User = { role: "admin"; username: string } | { role: "manager"; username: string; managerId: number; subdomain: string };
const state = vi.hoisted(() => ({
  user: { role: "admin", username: "tester" } as User,
  applied: 0,
  restarted: [] as string[],
  refuse: null as string | null,
}));
vi.mock("@/lib/auth.server", () => ({ readUser: async () => state.user }));
vi.mock("@/lib/routers.server", () => ({
  applyForwards: async () => {
    state.applied += 1;
    return state.refuse;
  },
  restartUnit: async (unit: string) => {
    state.restarted.push(unit);
    return state.refuse;
  },
}));
const enabled = Boolean(process.env["KARTY_TEST_PLATFORM_URL"]);
const clients: postgres.Sql[] = [];
let p: postgres.Sql;
afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
});
const draft = { serverId: 1, protocol: "tcp" as const, externalPort: 0, internalPort: 8291, autoMinutes: 60 };

describe.skipIf(!enabled)("port forwards and service restarts on PostgreSQL", () => {
  beforeAll(async () => {
    process.env["PLATFORM_DATABASE_URL"] = process.env["KARTY_TEST_PLATFORM_URL"] ?? "";
    p = postgres(process.env["PLATFORM_DATABASE_URL"], { onnotice: () => {} });
    clients.push(p);
    await p`truncate subscribers, card_batches, packages, card_designs, managers, servers, plans, audit_log, port_forwards cascade`;
    await p`insert into plans(id,name) values ('test','test')`;
    await p`insert into managers(id,name,username,network,subdomain,plan_id,expires_at)
            values (1, 'net 1', 'owner1', 'شبكة 1', 'net1', 'test', '2027-06-01')`;
    await p`insert into servers(id,manager_id,name,tunnel_ip,routeros,tunnel,api_port,state)
            values (1, 1, 'router-1', '10.143.11.2', 'v7', 'l2tp', 29434, 'accepted')`;
    const { db } = await import("@/lib/db.server");
    clients.push(db());
  });

  it("a network's owner can neither read, open, switch nor delete a forward, nor restart a service", async () => {
    const f = await import("@/lib/forwards.server");
    state.user = { role: "manager", username: "owner1", managerId: 1, subdomain: "net1" };
    expect((await f.listForwards()).ok).toBe(false);
    expect((await f.createForward(draft)).ok).toBe(false);
    expect((await f.switchForward(1, false)).ok).toBe(false);
    expect((await f.deleteForward(1)).ok).toBe(false);
    expect((await f.restartService("freeradius")).ok).toBe(false);
    expect(state.applied).toBe(0);
    expect(state.restarted).toEqual([]);
    expect(await p`select 1 from port_forwards`).toHaveLength(0);
  });

  it("the administration opens a forward on an automatic port with its closing time, applied at once", async () => {
    const f = await import("@/lib/forwards.server");
    state.user = { role: "admin", username: "tester" };
    expect(await f.createForward(draft)).toEqual({ ok: true });
    expect(state.applied).toBe(1);
    const list = await f.listForwards();
    if (!list.ok) throw new Error(list.error);
    const [one] = list.forwards;
    expect(one).toMatchObject({ serverId: 1, protocol: "tcp", internalPort: 8291, enabled: true, autoMinutes: 60 });
    expect(one?.externalPort).toBeGreaterThanOrEqual(20000);
    expect(one?.externalPort).toBeLessThanOrEqual(21000);
    const left = Date.parse(`${one?.expiresAt}Z`) - Date.now();
    expect(left).toBeGreaterThan(58 * 60_000);
    expect(left).toBeLessThanOrEqual(60 * 60_000);
    // The same public port cannot be opened twice; a port outside the range is refused.
    expect((await f.createForward({ ...draft, externalPort: one?.externalPort ?? 0 })).ok).toBe(false);
    expect((await f.createForward({ ...draft, externalPort: 8291 })).ok).toBe(false);
    expect((await f.createForward({ ...draft, serverId: 999 })).ok).toBe(false);
    expect(await p`select 1 from port_forwards`).toHaveLength(1);
  });

  it("switching off clears the closing time, switching on starts it again; both are recorded", async () => {
    const f = await import("@/lib/forwards.server");
    const id = (await p<{ id: number }[]>`select id::int as id from port_forwards`)[0]?.id ?? 0;
    expect(await f.switchForward(id, false)).toEqual({ ok: true });
    expect(await p`select 1 from port_forwards where not enabled and expires_at is null`).toHaveLength(1);
    expect(await f.switchForward(id, true)).toEqual({ ok: true });
    expect(await p`select 1 from port_forwards where enabled and expires_at > now() + interval '58 minutes'`).toHaveLength(1);
    const actions = await p<{ action: string }[]>`select action from audit_log order by id`;
    expect(actions.map((a) => a.action)).toEqual(["forward_saved", "forward_off", "forward_on"]);
  });

  it("says so when the server did not apply the change, and deleting a router removes its forwards", async () => {
    const f = await import("@/lib/forwards.server");
    state.refuse = "sudo: a password is required";
    const result = await f.createForward({ ...draft, protocol: "udp", externalPort: 20700, autoMinutes: 0 });
    expect(result.ok).toBe(false);
    state.refuse = null;
    expect(await p`select 1 from port_forwards where expires_at is null and protocol = 'udp'`).toHaveLength(1);
    const id =
      (await p<{ id: number }[]>`select id::int as id from port_forwards where protocol = 'udp'`)[0]?.id ?? 0;
    expect(await f.deleteForward(id)).toEqual({ ok: true });
    await p`delete from servers where id = 1`;
    expect(await p`select 1 from port_forwards`).toHaveLength(0);
  });

  it("records a restart, and reports the one the server refused", async () => {
    const f = await import("@/lib/forwards.server");
    expect(await f.restartService("xl2tpd")).toEqual({ ok: true });
    state.refuse = "did not come back";
    expect((await f.restartService("caddy")).ok).toBe(false);
    state.refuse = null;
    expect(state.restarted).toEqual(["xl2tpd", "caddy"]);
    const rows = await p<{ target: string }[]>`
      select target from audit_log where action = 'service_restarted' order by id`;
    expect(rows.map((r) => r.target)).toEqual(["xl2tpd", "caddy (فشل)"]);
  });
});
