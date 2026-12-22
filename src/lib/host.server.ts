import type { HostStatus } from "./platform.types";

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.min(100, Math.max(0, Math.round((part / whole) * 100))) : 0;

/** Readings of the VPS the website runs on. Only called when platform_db is configured. */
export async function readHostStatus(): Promise<HostStatus> {
  const os = await import("node:os");
  const { statfs } = await import("node:fs/promises");
  const { execFile } = await import("node:child_process");
  const active = (unit: string) =>
    new Promise<boolean>((resolve) => {
      execFile("systemctl", ["is-active", "--quiet", unit], { timeout: 4000 }, (error) =>
        resolve(!error),
      );
    });
  const [disk, freeradius, xl2tpd] = await Promise.all([
    statfs("/"),
    active("freeradius"),
    active("xl2tpd"),
  ]);
  return {
    cpu: percent(os.loadavg()[0] ?? 0, os.cpus().length),
    ram: percent(os.totalmem() - os.freemem(), os.totalmem()),
    disk: percent(disk.blocks - disk.bavail, disk.blocks),
    uptimeDays: Math.floor(os.uptime() / 86_400),
    // Accounting is part of the FreeRADIUS service.
    services: { freeradius, accounting: freeradius, tunnel: xl2tpd },
  };
}
