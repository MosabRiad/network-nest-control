import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getHostStatus } from "@/lib/platform.functions";
import type { HostStatus } from "@/lib/platform.types";
import { demoHost, type ServiceKey } from "./data";
import { useDemo } from "./store";

export type HostView = {
  /** False until the server's first reading arrives. */
  ready: boolean;
  /** Whole percentages for the meters. */
  cpuPercent: number;
  ramPercent: number;
  diskPercent: number;
  cpu: string;
  ram: string;
  disk: string;
  /** "2 أنوية · الحمل 0.16"; "1.4 / 4.0 GB". */
  cpuDetail: string;
  ramDetail: string;
  diskDetail: string;
  uptime: string;
  /** Service states read from the VPS, null when the panel keeps them itself. */
  services: Record<ServiceKey, boolean> | null;
};

const gb = (bytes: number) => (bytes / 1024 ** 3).toFixed(1);

function uptimeLabel(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  if (days > 0) return `${days} يوم و${hours} ساعة`;
  return hours > 0 ? `${hours} ساعة` : `${Math.floor(seconds / 60)} دقيقة`;
}

function view(data: Omit<HostStatus, "services">): Omit<HostView, "ready" | "services"> {
  return {
    cpuPercent: data.cpu,
    ramPercent: data.ram,
    diskPercent: data.disk,
    cpu: `${data.cpu}%`,
    ram: `${data.ram}%`,
    disk: `${data.disk}%`,
    cpuDetail: `${data.cores} نواة · الحمل ${data.load[0].toFixed(2)}`,
    ramDetail: `${gb(data.ramUsedBytes)} / ${gb(data.ramTotalBytes)} GB`,
    diskDetail: `${gb(data.diskUsedBytes)} / ${gb(data.diskTotalBytes)} GB`,
    uptime: uptimeLabel(data.uptimeSeconds),
  };
}

const WAITING: Omit<HostView, "ready" | "services"> = {
  cpuPercent: 0,
  ramPercent: 0,
  diskPercent: 0,
  cpu: "—",
  ram: "—",
  disk: "—",
  cpuDetail: "—",
  ramDetail: "—",
  diskDetail: "—",
  uptime: "—",
};

/** The VPS readings the administration sees. With platform_db they are read from the server itself. */
export function useHost(refresh = false): HostView {
  const { session } = useDemo();
  const read = useServerFn(getHostStatus);
  const { data } = useQuery({
    queryKey: ["host"],
    queryFn: () => read(),
    enabled: session.live && session.user?.role === "admin",
    refetchInterval: refresh ? 15_000 : false,
  });
  if (!session.live) return { ready: true, ...view(demoHost), services: null };
  if (!data) {
    return {
      ready: false,
      ...WAITING,
      services: {
        freeradius: false,
        accounting: false,
        tunnel: false,
        ipsec: false,
        database: false,
        web: false,
      },
    };
  }
  return { ready: true, ...view(data), services: data.services };
}
