import { useQuery, useQueryClient } from "@tanstack/react-query";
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
  createBatch as createBatchFn,
  createManager,
  createServer,
  getServerCredentials,
  deleteBatch,
  deleteDesign,
  deletePackage,
  deleteServer,
  deleteSubscribers,
  disconnectSubscribers as disconnectSubscribersFn,
  patchSubscribers as patchSubscribersFn,
  saveDesign as saveDesignFn,
  savePackage as savePackageFn,
  savePlan as savePlanFn,
  saveSettings,
  saveSubscriber as saveSubscriberFn,
  updateManager as updateManagerFn,
  updateServerState,
} from "@/lib/platform.functions";
import type {
  Boot,
  CredentialsResult,
  DisconnectResult,
  SaveResult,
} from "@/lib/platform.types";
import {
  demoBatches,
  demoDesigns,
  demoManagers,
  demoPackages,
  demoPlans,
  demoServers,
  demoSettings,
  demoSubscribers,
  type PlatformSettings,
  type ServiceKey,
} from "./data";
import {
  batchError,
  countsAsSubscriber,
  designError,
  generateCards,
  generateCredentials,
  isoToday,
  managerSummary,
  nextServerId,
  nextServerIp,
  packageError,
  serverLimitError,
  subscriberError,
  subscriberState,
  type BatchInput,
  type CardBatch,
  type CardDesign,
  type Credentials,
  type Manager,
  type Package,
  type Plan,
  type RouterOs,
  type Server,
  type SessionUser,
  type Subscriber,
  type Tunnel,
} from "./rules";

export type NewManager = Omit<Manager, "id" | "suspended">;
export type NewServer = {
  managerId: number;
  name: string;
  routeros: RouterOs;
  tunnel: Tunnel;
  model: string;
  /** The administration confirmed adding it past the plan's server limit. */
  overLimit: boolean;
};
export type AddServerResult =
  | { ok: true; server: Server }
  /** `limit` marks a refusal the administration may confirm and pass. */
  | { ok: false; error: string; limit: boolean };
export type ManagerChange = Partial<
  Pick<Manager, "planId" | "expiresAt" | "suspended" | "subdomain">
>;

export type PackageDraft = Omit<Package, "id"> & { id: number | null };
export type SubscriberInput = Omit<
  Subscriber,
  | "id"
  | "onlineServerId"
  | "ip"
  | "usedBytes"
  | "usedSeconds"
  | "firstUsedAt"
  | "createdAt"
  | "batchId"
  | "lockMac"
> & {
  id: number | null;
};
/** Arabic reason a change was refused before it was sent, or null when it was accepted. */
export type Refusal = string | null;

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
  packages: Package[];
  /** Subscribers added by hand, and the cards someone has already connected with. */
  subscribers: Subscriber[];
  /** Every generated card, used or not. */
  cards: Subscriber[];
  batches: CardBatch[];
  /** How each network's cards look when printed. */
  designs: CardDesign[];
  settings: PlatformSettings;
  services: Record<ServiceKey, boolean>;
  /** Arabic reason the last change was not saved, null when everything is saved. */
  saveError: string | null;
  clearSaveError: () => void;
  addManager: (input: NewManager, password: string) => Manager;
  updateManager: (id: number, patch: ManagerChange) => void;
  setManagerPassword: (id: number, password: string) => void;
  addServer: (input: NewServer) => AddServerResult;
  /** A router's saved secrets; `renew` replaces them with new ones. */
  serverCredentials: (serverId: number, renew: boolean) => Promise<CredentialsResult>;
  updateServer: (id: number, patch: Pick<Server, "state">) => void;
  removeServer: (id: number) => void;
  savePlan: (plan: Plan) => void;
  savePackage: (input: PackageDraft) => Refusal;
  removePackage: (id: number) => Refusal;
  saveSubscriber: (input: SubscriberInput) => Refusal;
  patchSubscribers: (
    ids: number[],
    patch: Partial<Pick<Subscriber, "suspended" | "expiresAt">>,
  ) => void;
  removeSubscribers: (ids: number[]) => void;
  /** Ends the sessions these accounts have open now; they may log in again unless stopped. */
  disconnectSubscribers: (ids: number[]) => Promise<DisconnectResult>;
  createBatch: (input: BatchInput) => Refusal;
  removeBatch: (id: number) => void;
  /** Saves a design; `id` 0 adds a new one. */
  saveDesign: (design: CardDesign) => Refusal;
  removeDesign: (id: number) => void;
  updateSettings: (settings: PlatformSettings) => void;
  setService: (key: ServiceKey, running: boolean) => void;
};

const DemoContext = createContext<DemoStore | null>(null);

const EMPTY = {
  plans: [],
  managers: [],
  servers: [],
  packages: [],
  subscribers: [],
  batches: [],
  designs: [],
  settings: demoSettings,
};
const LOCAL = {
  plans: demoPlans,
  managers: demoManagers,
  servers: demoServers,
  packages: demoPackages,
  subscribers: demoSubscribers,
  batches: demoBatches,
  designs: demoDesigns,
  settings: demoSettings,
};

/**
 * Holds the records the pages show. With platform_db every change is shown at
 * once and saved on the server; a refused save reloads the saved records.
 */
export function DemoStoreProvider({ boot, children }: { boot: Boot; children: ReactNode }) {
  const live = boot.mode === "database";
  const readings = useQuery({
    ...bootQuery,
    enabled: live && boot.user !== null,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });
  const currentBoot = live ? (readings.data ?? boot) : boot;
  const seed = live ? (currentBoot.data ?? EMPTY) : LOCAL;
  const [plans, setPlans] = useState(seed.plans);
  const [managers, setManagers] = useState(seed.managers);
  const [rawServers, setServers] = useState(seed.servers);
  const [packages, setPackages] = useState(seed.packages);
  // Every account RADIUS knows: subscribers added by hand and generated cards.
  const [accounts, setSubscribers] = useState(seed.subscribers);
  const [batches, setBatches] = useState(seed.batches);
  const [designs, setDesigns] = useState(seed.designs);
  const subscribers = useMemo(() => accounts.filter(countsAsSubscriber), [accounts]);
  const cards = useMemo(() => accounts.filter((s) => s.batchId !== null), [accounts]);
  const [settings, setSettings] = useState(seed.settings);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [services, setServices] = useState<Record<ServiceKey, boolean>>({
    freeradius: true,
    accounting: true,
    tunnel: true,
    ipsec: true,
    database: true,
    web: true,
  });

  // Fresh records from the server (after sign-in or a refused save) replace the shown ones.
  const shown = useRef(boot.stamp);
  useEffect(() => {
    if (shown.current === currentBoot.stamp) return;
    shown.current = currentBoot.stamp;
    setPlans(seed.plans);
    setManagers(seed.managers);
    setServers(seed.servers);
    setPackages(seed.packages);
    setSubscribers(seed.subscribers);
    setBatches(seed.batches);
    setDesigns(seed.designs);
    setSettings(seed.settings);
  }, [currentBoot.stamp, seed]);

  const queryClient = useQueryClient();
  const router = useRouter();
  useEffect(() => {
    if (live && boot.user && !currentBoot.user) void router.invalidate();
  }, [live, boot.user, currentBoot.user, router]);
  const send = {
    createManager: useServerFn(createManager),
    updateManager: useServerFn(updateManagerFn),
    createServer: useServerFn(createServer),
    getServerCredentials: useServerFn(getServerCredentials),
    updateServerState: useServerFn(updateServerState),
    deleteServer: useServerFn(deleteServer),
    savePlan: useServerFn(savePlanFn),
    saveSettings: useServerFn(saveSettings),
    savePackage: useServerFn(savePackageFn),
    deletePackage: useServerFn(deletePackage),
    saveSubscriber: useServerFn(saveSubscriberFn),
    patchSubscribers: useServerFn(patchSubscribersFn),
    deleteSubscribers: useServerFn(deleteSubscribers),
    disconnectSubscribers: useServerFn(disconnectSubscribersFn),
    createBatch: useServerFn(createBatchFn),
    deleteBatch: useServerFn(deleteBatch),
    saveDesign: useServerFn(saveDesignFn),
    deleteDesign: useServerFn(deleteDesign),
  };
  const sendRef = useRef(send);
  sendRef.current = send;

  const persist = useCallback(
    // `reload` fetches the saved records after a success too: new rows get their real numbers.
    (run: (fns: typeof send) => Promise<SaveResult>, reload = false) => {
      if (!live) return;
      const refresh = async () => {
        await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
        await router.invalidate();
      };
      const failed = async (message: string) => {
        setSaveError(message);
        await refresh();
      };
      run(sendRef.current)
        .then((result) => {
          if (!result.ok) return failed(result.error);
          setSaveError(null);
          return reload ? refresh() : undefined;
        })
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
      if (!manager) {
        return { ok: false, error: "اختر المدير الذي يتبع له السيرفر.", limit: false };
      }
      if (rawServers.some((s) => s.name === input.name)) {
        return { ok: false, error: "اسم السيرفر مستخدم لسيرفر آخر.", limit: false };
      }
      const plan = plans.find((p) => p.id === manager.planId);
      const refusal = serverLimitError(manager, plan, rawServers, input.overLimit);
      if (refusal) return { ok: false, error: refusal, limit: true };
      const server: Server = {
        managerId: input.managerId,
        name: input.name,
        routeros: input.routeros,
        tunnel: input.tunnel,
        model: input.model,
        id: nextServerId(rawServers),
        ip: nextServerIp(rawServers),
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
            overLimit: input.overLimit,
          },
        }),
      );
      return { ok: true, server };
    },
    [managers, plans, rawServers, persist],
  );

  // Without platform_db the secrets live as long as the open tab, like the other records.
  const localCredentials = useRef(new Map<number, Credentials>());
  const serverCredentials = useCallback(
    async (serverId: number, renew: boolean): Promise<CredentialsResult> => {
      if (live) {
        try {
          return await sendRef.current.getServerCredentials({ data: { id: serverId, renew } });
        } catch {
          return { ok: false, error: "تعذّر الاتصال بالخادم، لم تُجهّز مفاتيح السيرفر." };
        }
      }
      const kept = renew ? undefined : localCredentials.current.get(serverId);
      const cred = kept ?? generateCredentials();
      localCredentials.current.set(serverId, cred);
      return { ok: true, cred };
    },
    [live],
  );

  // Each router's counts come from the subscriber list, never from stored numbers.
  const servers = useMemo(() => {
    const today = isoToday();
    return rawServers.map((server) => {
      const fixed = subscribers.filter((s) => s.serverId === server.id);
      const state = (s: Subscriber) => subscriberState(s, today);
      return {
        ...server,
        subscribers: fixed.length,
        activeSubscribers: fixed.filter((s) => ["online", "offline"].includes(state(s))).length,
        online: accounts.filter((s) => s.onlineServerId === server.id).length,
      };
    });
  }, [rawServers, subscribers, accounts]);

  const savePackage = useCallback(
    (input: PackageDraft): Refusal => {
      const problem = packageError(input);
      if (problem) return problem;
      if (
        input.serverId !== null &&
        !rawServers.some((s) => s.id === input.serverId && s.managerId === input.managerId)
      ) {
        return "السيرفر المختار ليس من سيرفرات هذه الشبكة.";
      }
      const name = input.name.trim();
      if (
        packages.some(
          (p) => p.managerId === input.managerId && p.name === name && p.id !== input.id,
        )
      ) {
        return "يوجد باقة بهذا الاسم في الشبكة.";
      }
      const id = input.id ?? packages.reduce((max, p) => Math.max(max, p.id), 0) + 1;
      const saved: Package = { ...input, id, name };
      setPackages((list) =>
        input.id === null ? [...list, saved] : list.map((p) => (p.id === id ? saved : p)),
      );
      persist((fns) => fns.savePackage({ data: { ...input, name } }), true);
      return null;
    },
    [packages, rawServers, persist],
  );

  const removePackage = useCallback(
    (id: number): Refusal => {
      if (accounts.some((s) => s.packageId === id) || batches.some((b) => b.packageId === id)) {
        return "لا يمكن حذف باقة عليها مشتركون أو كروت. انقلهم إلى باقة أخرى أولاً.";
      }
      setPackages((list) => list.filter((p) => p.id !== id));
      persist((fns) => fns.deletePackage({ data: { id } }));
      return null;
    },
    [accounts, batches, persist],
  );

  const saveSubscriber = useCallback(
    (input: SubscriberInput): Refusal => {
      const manager = managers.find((m) => m.id === input.managerId);
      if (!manager) return "اختر الشبكة التي يتبع لها المشترك.";
      const problem = subscriberError(
        input,
        accounts.filter((s) => s.id !== input.id).map((s) => s.username),
        packages.filter((p) => p.managerId === input.managerId),
        rawServers.filter((s) => s.managerId === input.managerId),
      );
      if (problem) return problem;
      if (input.id === null) {
        const { status } = managerSummary(manager, plans, rawServers, subscribers, isoToday());
        if (status.state !== "running") return status.reason;
      }
      const id = input.id ?? accounts.reduce((max, s) => Math.max(max, s.id), 0) + 1;
      const fresh = {
        batchId: null,
        lockMac: false,
        onlineServerId: null,
        ip: null,
        usedBytes: 0,
        usedSeconds: 0,
        firstUsedAt: null,
        createdAt: isoToday(),
      };
      setSubscribers((list) =>
        input.id === null
          ? [{ ...input, ...fresh, id }, ...list]
          : list.map((s) => (s.id === id ? { ...s, ...input, id } : s)),
      );
      persist((fns) => fns.saveSubscriber({ data: input }), true);
      return null;
    },
    [managers, plans, rawServers, packages, accounts, subscribers, persist],
  );

  const createBatch = useCallback(
    (input: BatchInput): Refusal => {
      const manager = managers.find((m) => m.id === input.managerId);
      if (!manager) return "اختر الشبكة التي تتبع لها الكروت.";
      const problem = batchError(
        input,
        packages.filter((p) => p.managerId === input.managerId),
        rawServers.filter((s) => s.managerId === input.managerId),
      );
      if (problem) return problem;
      const name = input.name.trim();
      if (batches.some((b) => b.managerId === input.managerId && b.name === name)) {
        return "يوجد دفعة بهذا الاسم في الشبكة.";
      }
      const { status } = managerSummary(manager, plans, rawServers, subscribers, isoToday());
      if (status.state !== "running") return status.reason;
      if (live) {
        // The server draws the names (it knows every network's accounts) and sends the cards back.
        persist((fns) => fns.createBatch({ data: { ...input, name } }), true);
        return null;
      }
      const names = new Set(accounts.map((s) => s.username));
      const drawn = generateCards(
        input,
        (username) => names.has(username),
        (below) => Math.floor(Math.random() * below),
      );
      if (drawn.length < input.count) {
        return "تعذّر إيجاد أسماء مستخدمين كافية غير مستخدمة. زد طول اسم المستخدم أو غيّر البادئة.";
      }
      const batchId = batches.reduce((max, b) => Math.max(max, b.id), 0) + 1;
      const firstId = accounts.reduce((max, s) => Math.max(max, s.id), 0) + 1;
      setBatches((list) => [
        {
          id: batchId,
          managerId: input.managerId,
          name,
          packageId: input.packageId,
          price: input.price,
          createdAt: isoToday(),
        },
        ...list,
      ]);
      setSubscribers((list) => [
        ...drawn.map((card, i) => ({
          id: firstId + i,
          managerId: input.managerId,
          packageId: input.packageId,
          serverId: input.serverId,
          service: input.service,
          username: card.username,
          password: card.password,
          firstName: name,
          lastName: "",
          sessions: input.sessions,
          mac: "",
          expiresAt: input.expiresAt,
          suspended: false,
          mobile: "",
          address: "",
          notes: "",
          staticIp: "",
          createdAt: isoToday(),
          batchId,
          lockMac: input.lockMac,
          onlineServerId: null,
          ip: null,
          usedBytes: 0,
          usedSeconds: 0,
          firstUsedAt: null,
        })),
        ...list,
      ]);
      return null;
    },
    [live, managers, plans, rawServers, packages, accounts, subscribers, batches, persist],
  );

  const author = boot.user?.username ?? "admin";
  const saveDesign = useCallback(
    (input: CardDesign): Refusal => {
      if (!managers.some((m) => m.id === input.managerId))
        return "اختر الشبكة التي يتبع لها التصميم.";
      const problem = designError(input);
      if (problem) return problem;
      const name = input.name.trim();
      if (
        designs.some((d) => d.managerId === input.managerId && d.name === name && d.id !== input.id)
      ) {
        return "يوجد تصميم بهذا الاسم في الشبكة.";
      }
      const fresh = input.id === 0;
      const saved: CardDesign = fresh
        ? {
            ...input,
            name,
            id: designs.reduce((max, d) => Math.max(max, d.id), 0) + 1,
            createdBy: author,
            createdAt: isoToday(),
          }
        : { ...input, name };
      setDesigns((list) =>
        fresh ? [saved, ...list] : list.map((d) => (d.id === saved.id ? saved : d)),
      );
      persist(
        (fns) =>
          fns.saveDesign({
            data: {
              id: fresh ? null : input.id,
              managerId: input.managerId,
              name,
              width: input.width,
              height: input.height,
              background: input.background,
              image: input.image,
              labels: input.labels,
              currency: input.currency,
              fields: input.fields,
              sheet: input.sheet,
            },
          }),
        true,
      );
      return null;
    },
    [managers, designs, author, persist],
  );

  const value = useMemo<DemoStore>(
    () => ({
      session: { live, user: boot.user, label: boot.label, network: boot.network },
      plans,
      managers,
      servers,
      packages,
      subscribers,
      cards,
      batches,
      createBatch,
      removeBatch: (id) => {
        setBatches((list) => list.filter((b) => b.id !== id));
        setSubscribers((list) => list.filter((s) => s.batchId !== id));
        persist((fns) => fns.deleteBatch({ data: { id } }));
      },
      designs,
      saveDesign,
      removeDesign: (id) => {
        setDesigns((list) => list.filter((d) => d.id !== id));
        persist((fns) => fns.deleteDesign({ data: { id } }));
      },
      savePackage,
      removePackage,
      saveSubscriber,
      patchSubscribers: (ids, patch) => {
        if (ids.length === 0) return;
        // A stopped account loses the session it has open; the server ends it on the router.
        const cut = patch.suspended === true ? { onlineServerId: null, ip: null } : {};
        setSubscribers((list) =>
          list.map((s) => (ids.includes(s.id) ? { ...s, ...patch, ...cut } : s)),
        );
        persist((fns) => fns.patchSubscribers({ data: { ids, ...patch } }), patch.suspended === true);
      },
      disconnectSubscribers: async (ids) => {
        if (ids.length === 0) return { ok: true, done: 0 };
        if (!live) {
          const done = accounts.filter((s) => ids.includes(s.id) && s.onlineServerId !== null);
          setSubscribers((list) =>
            list.map((s) => (ids.includes(s.id) ? { ...s, onlineServerId: null, ip: null } : s)),
          );
          return { ok: true, done: done.length };
        }
        try {
          const result = await sendRef.current.disconnectSubscribers({ data: { ids } });
          await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
          return result;
        } catch {
          return { ok: false, error: "تعذّر الاتصال بالخادم، لم يُرسل طلب الفصل." };
        }
      },
      removeSubscribers: (ids) => {
        if (ids.length === 0) return;
        setSubscribers((list) => list.filter((s) => !ids.includes(s.id)));
        persist((fns) => fns.deleteSubscribers({ data: { ids } }));
      },
      settings,
      services,
      saveError,
      clearSaveError: () => setSaveError(null),
      addManager,
      addServer,
      serverCredentials,
      updateManager: (id, patch) => {
        setManagers((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));
        persist((fns) => fns.updateManager({ data: { id, ...patch } }));
      },
      setManagerPassword: (id, password) =>
        persist((fns) => fns.updateManager({ data: { id, password } })),
      updateServer: (id, patch) => {
        setServers((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
        persist((fns) => fns.updateServerState({ data: { id, state: patch.state } }), true);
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
      packages,
      subscribers,
      cards,
      accounts,
      queryClient,
      batches,
      designs,
      saveDesign,
      settings,
      services,
      saveError,
      addManager,
      addServer,
      serverCredentials,
      createBatch,
      savePackage,
      removePackage,
      saveSubscriber,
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
