import { pingReading, type Server } from "@/components/dashboard/rules";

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
