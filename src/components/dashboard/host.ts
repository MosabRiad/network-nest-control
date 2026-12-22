import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getHostStatus } from "@/lib/platform.functions";
import { demoHost, type ServiceKey } from "./data";
import { useDemo } from "./store";

export type HostView = {
  cpu: string;
  ram: string;
  disk: string;
  extra: { label: string; value: string; hint?: string };
  /** Service states read from the VPS, null when the panel keeps them itself. */
  services: Record<ServiceKey, boolean> | null;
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
  if (!session.live) {
    return {
      cpu: `${demoHost.cpu}%`,
      ram: `${demoHost.ram}%`,
      disk: `${demoHost.disk}%`,
      extra: { label: "حركة البيانات", value: `↓${demoHost.rx} ↑${demoHost.tx}`, hint: "Mbps" },
      services: null,
    };
  }
  const show = (value: number | undefined) => (value === undefined ? "—" : `${value}%`);
  return {
    cpu: show(data?.cpu),
    ram: show(data?.ram),
    disk: show(data?.disk),
    extra: { label: "مدة تشغيل الخادم", value: data ? `${data.uptimeDays} يوم` : "—" },
    services: data?.services ?? { freeradius: false, accounting: false, tunnel: false },
  };
}
