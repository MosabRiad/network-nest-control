import {
  disconnectRequest,
  sessionTimeoutRequest,
  pingReading,
  type OpenSession,
  type Server,
} from "@/components/dashboard/rules";

/** VPS-only process boundary. No shell interpolation and only private tunnel addresses. */
async function command(file: string, args: string[], timeout = 4000): Promise<string> {
  const { execFile } = await import("node:child_process");
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { timeout, maxBuffer: 32_768, env: { ...process.env, LC_ALL: "C" } },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

export async function routerReading(server: Server): Promise<Server> {
  if (!/^10\.143\.\d{1,3}\.\d{1,3}$/.test(server.ip) || server.state === "موقوف")
    return { ...server, ping: null, loss: 100, apiConnected: false };
  let output = "";
  try {
    output = await command("ping", ["-n", "-c", "1", "-W", "1", server.ip], 2000);
  } catch {
    /* Unreachable. */
  }
  const reading = pingReading(output);
  // A listening API port is not proof of an authenticated MikroTik API session.
  return { ...server, ...reading, state: reading.ping !== null ? "مقبول" : server.state };
}

export async function controlTunnel(ip: string, enabled: boolean): Promise<void> {
  if (!/^10\.143\.\d{1,3}\.\d{1,3}$/.test(ip)) throw new Error("Invalid tunnel IP");
  await command(
    "sudo",
    ["-n", "/usr/local/sbin/karty-router-state", ip, enabled ? "enable" : "disable"],
    8000,
  );
}

/**
 * Tells one router to end one open session (RADIUS Disconnect-Request through the tunnel).
 * The router's secret goes through a private file, never the process list. True when the
 * router acknowledged.
 */
export async function disconnectSession(
  routerIp: string,
  port: number,
  secret: string,
  session: OpenSession,
): Promise<boolean> {
  return radiusSessionRequest(routerIp, port, secret, "disconnect", disconnectRequest(session));
}

/** CoA applies the remaining lifetime to an existing connection, without a forced logout. */
export async function updateSessionTimeout(
  routerIp: string, port: number, secret: string, session: OpenSession, seconds: number,
): Promise<boolean> {
  if (!Number.isInteger(seconds) || seconds <= 0 || seconds > 4_294_967_295) return false;
  return radiusSessionRequest(routerIp, port, secret, "coa", sessionTimeoutRequest(session, seconds));
}

async function radiusSessionRequest(
  routerIp: string, port: number, secret: string, kind: "coa" | "disconnect", request: string,
): Promise<boolean> {
  if (!/^10\.143\.\d{1,3}\.\d{1,3}$/.test(routerIp)) return false;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  const { spawn } = await import("node:child_process");
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const folder = await mkdtemp(join(tmpdir(), "karty-coa-"));
  try {
    const file = join(folder, "secret");
    await writeFile(file, secret, { mode: 0o600 });
    return await new Promise<boolean>((resolve) => {
      const child = spawn(
        "radclient",
        ["-t", "3", "-r", "1", "-S", file, `${routerIp}:${port}`, kind],
        { stdio: ["pipe", "ignore", "ignore"], env: { ...process.env, LC_ALL: "C" } },
      );
      const timer = setTimeout(() => child.kill(), 6000);
      child.on("error", () => resolve(false));
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve(code === 0);
      });
      child.stdin.on("error", () => resolve(false));
      child.stdin.end(`${request}\n`);
    });
  } catch {
    return false;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/**
 * Registers a router on this VPS (its tunnel account and RADIUS secret) or removes it and
 * frees its address. Only the address is passed: the root-owned helper reads the keys from
 * platform_db itself. `output` is what the helper printed when it refused.
 */
export async function syncRouter(
  ip: string,
  action: "add" | "remove",
): Promise<{ ok: true } | { ok: false; output: string }> {
  if (!/^10\.143\.\d{1,3}\.\d{1,3}$/.test(ip)) return { ok: false, output: "Invalid tunnel address." };
  const { execFile } = await import("node:child_process");
  return new Promise((resolve) => {
    execFile(
      "sudo",
      ["-n", "/usr/local/sbin/karty-router-sync", action, ip],
      { timeout: 30_000, maxBuffer: 65_536, env: { ...process.env, LC_ALL: "C" } },
      (error, _stdout, stderr) =>
        resolve(error ? { ok: false, output: `${error.message}\n${stderr}` } : { ok: true }),
    );
  });
}

/** What a root-owned helper printed when it refused, or null when it finished. */
function helper(file: string, args: string[], timeout: number): Promise<string | null> {
  return import("node:child_process").then(
    ({ execFile }) =>
      new Promise((resolve) => {
        execFile(
          "sudo",
          ["-n", file, ...args],
          { timeout, maxBuffer: 65_536, env: { ...process.env, LC_ALL: "C" } },
          (error, _stdout, stderr) => resolve(error ? `${error.message}\n${stderr}` : null),
        );
      }),
  );
}

/**
 * Rewrites the VPS's forwarding rules from the `port_forwards` rows. Nothing is passed: the
 * root-owned helper reads and checks the rows itself, so the site cannot open a port of its own.
 */
export const applyForwards = () => helper("/usr/local/sbin/karty-port-forward", ["apply"], 20_000);

/** Restarts one of the four services the helper knows; it has no way to stop one. */
export const restartUnit = (unit: "freeradius" | "xl2tpd" | "ipsec" | "caddy") =>
  helper("/usr/local/sbin/karty-service-restart", [unit], 60_000);
