import { cpuUsage, memoryReading } from "@/components/dashboard/rules";
import type { HostStatus } from "./platform.types";

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.min(100, Math.max(0, Math.round((part / whole) * 100))) : 0;

/** Shorter gaps between two readers reuse the last figure: a tiny sample is all noise. */
const MIN_SAMPLE_MS = 5_000;
let previous: { stat: string; at: number; busy: number | null } = { stat: "", at: 0, busy: null };

/** Readings of the VPS the website runs on. Only called when platform_db is configured. */
export async function readHostStatus(): Promise<HostStatus> {
  const os = await import("node:os");
  const { statfs, readFile } = await import("node:fs/promises");
  const { execFile } = await import("node:child_process");
  const active = (unit: string) =>
    new Promise<boolean>((resolve) => {
      execFile("systemctl", ["is-active", "--quiet", unit], { timeout: 4000 }, (error) =>
        resolve(!error),
      );
    });
  const anyActive = async (units: string[]) => (await Promise.all(units.map(active))).some(Boolean);
  // The processor's work since the previous reading (the panel asks every 15 seconds), read
  // before the service checks start: a short sample taken while they run shows their own burst.
  const stat = await readFile("/proc/stat", "utf8").catch(() => "");
  const now = Date.now();
  let busy = previous.busy;
  if (now - previous.at >= MIN_SAMPLE_MS) {
    busy = previous.stat ? cpuUsage(previous.stat, stat) : null;
    previous = { stat, at: now, busy };
  }
  const [disk, meminfo, freeradius, xl2tpd, ipsec, database, web, caddy] = await Promise.all([
    statfs("/"),
    readFile("/proc/meminfo", "utf8").catch(() => ""),
    active("freeradius"),
    active("xl2tpd"),
    // The unit's name differs between Ubuntu releases.
    anyActive(["strongswan-starter", "strongswan", "ipsec"]),
    active("postgresql"),
    active("karty-web"),
    active("caddy"),
  ]);
  // Linux keeps file cache in "free" memory's place; MemAvailable is what programs can still take.
  const memory = memoryReading(meminfo) ?? {
    usedBytes: os.totalmem() - os.freemem(),
    totalBytes: os.totalmem(),
  };
  const cores = os.cpus().length;
  const [one = 0, five = 0, fifteen = 0] = os.loadavg();
  const diskTotal = disk.blocks * disk.bsize;
  const diskUsed = (disk.blocks - disk.bfree) * disk.bsize;
  return {
    // The load average stands in for the first reading and where /proc/stat cannot be read.
    cpu: busy ?? percent(one, cores),
    cores,
    load: [one, five, fifteen],
    ram: percent(memory.usedBytes, memory.totalBytes),
    ramUsedBytes: memory.usedBytes,
    ramTotalBytes: memory.totalBytes,
    // Space root keeps for itself counts as taken, as `df` shows it.
    disk: percent(disk.blocks - disk.bavail, disk.blocks),
    diskUsedBytes: diskUsed,
    diskTotalBytes: diskTotal,
    uptimeSeconds: Math.floor(os.uptime()),
    // Accounting is part of the FreeRADIUS service.
    services: { freeradius, accounting: freeradius, tunnel: xl2tpd, ipsec, database, web, caddy },
  };
}
