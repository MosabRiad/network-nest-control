import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { bootQuery } from "@/lib/boot";
import {
  createManager,
  createServer,
  deleteServer,
  savePlan as savePlanFn,
  saveSettings,
  updateManager as updateManagerFn,
  updateServerState,
} from "@/lib/platform.functions";
import type { Boot, SaveResult } from "@/lib/platform.types";
import {
  demoManagers,
  demoPlans,
  demoServers,
  demoSettings,
  demoSubscribers,
  type PlatformSettings,
  type ServiceKey,
  type Subscriber,
} from "./data";
import {
  canAddServer,
  nextServerId,
  nextServerIp,
  type Manager,
  type Plan,
  type RouterOs,
  type Server,
  type SessionUser,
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
export type ManagerChange = Partial<
  Pick<Manager, "planId" | "expiresAt" | "suspended" | "subdomain">
>;

export type Session = {
  /** True when records and sign-in come from platform_db on the VPS. */
  live: boolean;
  user: SessionUser | null;
  /** Network label of the opened address, null on the platform's own address. */
  label: string | null;
  /** Name of the network that owns the opened address. */
  network: string | null;
};

type DemoStore = {
  session: Session;
  plans: Plan[];
  managers: Manager[];
  servers: Server[];
  subscribers: Subscriber[];
  settings: PlatformSettings;
  services: Record<ServiceKey, boolean>;
  /** Arabic reason the last change was not saved, null when everything is saved. */
  saveError: string | null;
  clearSaveError: () => void;
  addManager: (input: NewManager, password: string) => Manager;
  updateManager: (id: number, patch: ManagerChange) => void;
  setManagerPassword: (id: number, password: string) => void;
  addServer: (input: NewServer) => AddServerResult;
  updateServer: (id: number, patch: Pick<Server, "state">) => void;
  removeServer: (id: number) => void;
  savePlan: (plan: Plan) => void;
  updateSettings: (settings: PlatformSettings) => void;
  setService: (key: ServiceKey, running: boolean) => void;
};

const DemoContext = createContext<DemoStore | null>(null);

const EMPTY = { plans: [], managers: [], servers: [], settings: demoSettings };
const LOCAL = {
  plans: demoPlans,
  managers: demoManagers,
  servers: demoServers,
  settings: demoSettings,
};

/**
 * Holds the records the pages show. With platform_db every change is shown at
 * once and saved on the server; a refused save reloads the saved records.
 */
export function DemoStoreProvider({ boot, children }: { boot: Boot; children: ReactNode }) {
  const live = boot.mode === "database";
  const seed = live ? (boot.data ?? EMPTY) : LOCAL;
  const [plans, setPlans] = useState(seed.plans);
  const [managers, setManagers] = useState(seed.managers);
  const [servers, setServers] = useState(seed.servers);
  const [settings, setSettings] = useState(seed.settings);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [services, setServices] = useState<Record<ServiceKey, boolean>>({
    freeradius: true,
    accounting: true,
    tunnel: true,
  });

  // Fresh records from the server (after sign-in or a refused save) replace the shown ones.
  const shown = useRef(boot.stamp);
  useEffect(() => {
    if (shown.current === boot.stamp) return;
    shown.current = boot.stamp;
    setPlans(seed.plans);
    setManagers(seed.managers);
    setServers(seed.servers);
    setSettings(seed.settings);
  }, [boot.stamp, seed]);

  const queryClient = useQueryClient();
  const router = useRouter();
  const send = {
    createManager: useServerFn(createManager),
    updateManager: useServerFn(updateManagerFn),
    createServer: useServerFn(createServer),
    updateServerState: useServerFn(updateServerState),
    deleteServer: useServerFn(deleteServer),
    savePlan: useServerFn(savePlanFn),
    saveSettings: useServerFn(saveSettings),
  };
  const sendRef = useRef(send);
  sendRef.current = send;

  const persist = useCallback(
    (run: (fns: typeof send) => Promise<SaveResult>) => {
      if (!live) return;
      const failed = async (message: string) => {
        setSaveError(message);
        await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
        await router.invalidate();
      };
      run(sendRef.current)
        .then((result) => (result.ok ? setSaveError(null) : failed(result.error)))
        .catch(() => failed("تعذّر الاتصال بالخادم، لم يُحفظ التغيير."));
    },
    [live, queryClient, router],
  );

  const addManager = useCallback(
    (input: NewManager, password: string) => {
      const manager: Manager = {
        ...input,
        id: managers.reduce((max, m) => Math.max(max, m.id), 0) + 1,
        suspended: false,
      };
      setManagers((list) => [...list, manager]);
      persist((fns) =>
        fns.createManager({
          data: {
            id: manager.id,
            name: manager.name,
            username: manager.username,
            network: manager.network,
            subdomain: manager.subdomain,
            planId: manager.planId,
            expiresAt: manager.expiresAt,
            password,
          },
        }),
      );
      return manager;
    },
    [managers, persist],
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
      if (servers.some((s) => s.name === input.name)) {
        return { ok: false, error: "اسم السيرفر مستخدم لسيرفر آخر." };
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
      persist((fns) =>
        fns.createServer({
          data: {
            id: server.id,
            managerId: server.managerId,
            name: server.name,
            ip: server.ip,
            routeros: server.routeros,
            tunnel: server.tunnel,
            model: server.model,
            apiPort: server.apiPort,
          },
        }),
      );
      return { ok: true, server };
    },
    [managers, plans, servers, persist],
  );

  const value = useMemo<DemoStore>(
    () => ({
      session: { live, user: boot.user, label: boot.label, network: boot.network },
      plans,
      managers,
      servers,
      subscribers: live ? [] : demoSubscribers,
      settings,
      services,
      saveError,
      clearSaveError: () => setSaveError(null),
      addManager,
      addServer,
      updateManager: (id, patch) => {
        setManagers((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));
        persist((fns) => fns.updateManager({ data: { id, ...patch } }));
      },
      setManagerPassword: (id, password) =>
        persist((fns) => fns.updateManager({ data: { id, password } })),
      updateServer: (id, patch) => {
        setServers((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
        persist((fns) => fns.updateServerState({ data: { id, state: patch.state } }));
      },
      removeServer: (id) => {
        setServers((list) => list.filter((s) => s.id !== id));
        persist((fns) => fns.deleteServer({ data: { id } }));
      },
      savePlan: (plan) => {
        setPlans((list) =>
          list.some((p) => p.id === plan.id)
            ? list.map((p) => (p.id === plan.id ? plan : p))
            : [...list, plan],
        );
        persist((fns) => fns.savePlan({ data: plan }));
      },
      updateSettings: (next) => {
        setSettings(next);
        persist((fns) => fns.saveSettings({ data: next }));
      },
      setService: (key, running) => setServices((current) => ({ ...current, [key]: running })),
    }),
    [
      live,
      boot.user,
      boot.label,
      boot.network,
      plans,
      managers,
      servers,
      settings,
      services,
      saveError,
      addManager,
      addServer,
      persist,
    ],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoStore {
  const store = useContext(DemoContext);
  if (!store) throw new Error("useDemo must be used inside DemoStoreProvider");
  return store;
}
