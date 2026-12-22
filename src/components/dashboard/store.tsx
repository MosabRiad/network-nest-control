import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import {
  demoManagers,
  demoPlans,
  demoServers,
  demoSettings,
  type PlatformSettings,
  type ServiceKey,
} from "./data";
import {
  canAddServer,
  nextServerId,
  nextServerIp,
  type Manager,
  type Plan,
  type RouterOs,
  type Server,
  type Tunnel,
} from "./rules";

export type NewManager = Omit<Manager, "id" | "suspended">;
export type NewServer = {
  managerId: number;
  name: string;
  routeros: RouterOs;
  tunnel: Tunnel;
  model: string;
};
export type AddServerResult = { ok: true; server: Server } | { ok: false; error: string };

type DemoStore = {
  plans: Plan[];
  managers: Manager[];
  servers: Server[];
  settings: PlatformSettings;
  services: Record<ServiceKey, boolean>;
  addManager: (input: NewManager) => Manager;
  updateManager: (id: number, patch: Partial<Manager>) => void;
  addServer: (input: NewServer) => AddServerResult;
  updateServer: (id: number, patch: Partial<Server>) => void;
  removeServer: (id: number) => void;
  savePlan: (plan: Plan) => void;
  updateSettings: (patch: Partial<PlatformSettings>) => void;
  setService: (key: ServiceKey, running: boolean) => void;
};

const DemoContext = createContext<DemoStore | null>(null);

/** Holds the demo records for the open tab. Nothing is saved after a refresh. */
export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const [plans, setPlans] = useState(demoPlans);
  const [managers, setManagers] = useState(demoManagers);
  const [servers, setServers] = useState(demoServers);
  const [settings, setSettings] = useState(demoSettings);
  const [services, setServices] = useState<Record<ServiceKey, boolean>>({
    freeradius: true,
    accounting: true,
    tunnel: true,
  });

  const addManager = useCallback(
    (input: NewManager) => {
      const manager: Manager = {
        ...input,
        id: managers.reduce((max, m) => Math.max(max, m.id), 0) + 1,
        suspended: false,
      };
      setManagers((list) => [...list, manager]);
      return manager;
    },
    [managers],
  );

  const addServer = useCallback(
    (input: NewServer): AddServerResult => {
      const manager = managers.find((m) => m.id === input.managerId);
      if (!manager) return { ok: false, error: "اختر المدير الذي يتبع له السيرفر." };
      const plan = plans.find((p) => p.id === manager.planId);
      if (!canAddServer(manager, plan, servers)) {
        return {
          ok: false,
          error: `وصل ${manager.name} إلى الحد الأقصى للسيرفرات في خطته (${plan?.maxServers ?? 0}).`,
        };
      }
      const server: Server = {
        ...input,
        id: nextServerId(servers),
        ip: nextServerIp(servers),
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
        apiPort: 20000 + Math.floor(Math.random() * 40000),
      };
      setServers((list) => [...list, server]);
      return { ok: true, server };
    },
    [managers, plans, servers],
  );

  const value = useMemo<DemoStore>(
    () => ({
      plans,
      managers,
      servers,
      settings,
      services,
      addManager,
      addServer,
      updateManager: (id, patch) =>
        setManagers((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m))),
      updateServer: (id, patch) =>
        setServers((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s))),
      removeServer: (id) => setServers((list) => list.filter((s) => s.id !== id)),
      savePlan: (plan) =>
        setPlans((list) =>
          list.some((p) => p.id === plan.id)
            ? list.map((p) => (p.id === plan.id ? plan : p))
            : [...list, plan],
        ),
      updateSettings: (patch) => setSettings((current) => ({ ...current, ...patch })),
      setService: (key, running) => setServices((current) => ({ ...current, [key]: running })),
    }),
    [plans, managers, servers, settings, services, addManager, addServer],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoStore {
  const store = useContext(DemoContext);
  if (!store) throw new Error("useDemo must be used inside DemoStoreProvider");
  return store;
}
