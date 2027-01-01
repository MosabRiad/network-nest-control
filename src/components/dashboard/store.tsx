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
import { bootQuery, liveSessionsQuery, networkReadingsQuery } from "@/lib/boot";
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
  cleanTables as cleanTablesFn,
  createForward as createForwardFn,
  deleteForward as deleteForwardFn,
  getForwards,
  restartService as restartServiceFn,
  switchForward as switchForwardFn,
  backupCatalogue as backupCatalogueFn,
  exportBackup as exportBackupFn,
  exportNetworkBackup as exportNetworkBackupFn,
  restoreNetworkBackup as restoreNetworkBackupFn,
  getLog,
  importAccounts as importAccountsFn,
  resyncServer as resyncServerFn,
  restoreBackup as restoreBackupFn,
  patchSubscribers as patchSubscribersFn,
  saveDesign as saveDesignFn,
  savePackage as savePackageFn,
  savePlan as savePlanFn,
  saveSettings,
  saveNetworkSettings,
  saveSubscriber as saveSubscriberFn,
  updateManager as updateManagerFn,
  updateServerState,
} from "@/lib/platform.functions";
import type {
  BackupResult,
  Boot,
  CleanResult,
  CredentialsResult,
  DisconnectResult,
  ForwardsResult,
  ImportResult,
  LogResult,
  SaveResult,
} from "@/lib/platform.types";
import {
  demoBatches,
  demoDeletedServers,
  demoDesigns,
  demoLog,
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
  BACKUP_APP,
  BACKUP_VERSION,
  NEW_SERVER,
  RESTORE_WORD,
  type BackupCatalogueResult,
  type SavedBackup,
  type RestoreOptions,
  combineBackupTables,
  DEFAULT_RESTORE,
  backupError,
  batchError,
  PLATFORM_REFRESH_MS,
  applyLive,
  countsAsSubscriber,
  liveSessionCount,
  networkSettingsError,
  type NetworkSettings,
  usedUp,
  packageActivation,
  designError,
  generateCards,
  generateCommunity,
  generateCredentials,
  importPlan,
  isoSecond,
  isoToday,
  managerSummary,
  nextServerId,
  nextServerIp,
  packageError,
  planAllows,
  restoreConflicts,
  serverLimitError,
  subscriberError,
  subscriberState,
  type BackupFile,
  type CleanTask,
  forwardExpiry,
  forwardProblem,
  pickForwardPort,
  type ForwardDraft,
  type PortForward,
  type RestartUnit,
  type BatchInput,
  type CardBatch,
  type CardDesign,
  type Credentials,
  type DeletedServer,
  type ImportedAccount,
  type LogEntry,
  type Manager,
  type Package,
  type Plan,
  type PlanPermission,
  type RouterOs,
  type ServiceType,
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
  apiEnabled: boolean;
  snmpEnabled: boolean;
  /** The administration confirmed adding it past the plan's server limit. */
  overLimit: boolean;
};
export type ImportRequest = {
  managerId: number;
  packageId: number;
  service: ServiceType;
  expiresAt: string;
  update: boolean;
  accounts: ImportedAccount[];
};
export type AddServerResult =
  | { ok: true; server: Server }
  /** `limit` marks a refusal the administration may confirm and pass. */
  | { ok: false; error: string; limit: boolean };
export type ManagerChange = Partial<
  Pick<Manager, "username" | "planId" | "expiresAt" | "suspended" | "subdomain">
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
  | "firstUse"
  | "startedAt"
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
  /** True on the administration's own address. */
  adminHost: boolean;
  /** True when the server no longer knows the account this page was opened with. */
  expired: boolean;
};

const UNREACHABLE = "تعذّر الاتصال بالخادم.";
const NOT_SENT: SaveResult = { ok: false, error: "تعذّر الاتصال بالخادم، لم يُنفَّذ الطلب." };

type DemoStore = {
  session: Session;
  plans: Plan[];
  managers: Manager[];
  servers: Server[];
  /** Routers deleted for good: a record only, their addresses are free. */
  deletedServers: DeletedServer[];
  /** What the signed-in account may do: everything, or what the network's plan allows. */
  can: (permission: PlanPermission) => boolean;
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
  /** Deletes the router for good, on the VPS too; its address becomes free. */
  removeServer: (id: number) => void;
  /** Registers the router on the VPS again from its saved keys. */
  resyncServer: (id: number) => Promise<SaveResult>;
  importAccounts: (input: ImportRequest) => Promise<ImportResult>;
  exportBackup: () => Promise<BackupResult>;
  /** Replaces every record with the file's; `word` must be RESTORE. */
  backupCatalogue: (action: "list" | "create" | "get" | "delete", id?: string) => Promise<BackupCatalogueResult>;
  restoreBackup: (file: unknown, word: string, options?: RestoreOptions) => Promise<SaveResult>;
  /** The signed-in network's own records as a file, and their replacement from one. */
  exportNetworkBackup: () => Promise<BackupResult>;
  restoreNetworkBackup: (file: unknown, word: string, options?: RestoreOptions) => Promise<SaveResult>;
  /** One task of the administration's table cleaner. */
  cleanTables: (task: CleanTask, days: number) => Promise<CleanResult>;
  /** The administration's port forwards to routers behind the tunnel. */
  loadForwards: () => Promise<ForwardsResult>;
  addForward: (draft: ForwardDraft) => Promise<SaveResult>;
  switchForward: (id: number, enabled: boolean) => Promise<SaveResult>;
  removeForward: (id: number) => Promise<SaveResult>;
  /** Restarts one VPS service; there is no stop. */
  restartService: (unit: RestartUnit) => Promise<SaveResult>;
  loadLog: () => Promise<LogResult>;
  logEntries: LogEntry[];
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
  saveNetworkSettings: (settings: NetworkSettings) => Promise<SaveResult>;
  setService: (key: ServiceKey, running: boolean) => void;
};

const DemoContext = createContext<DemoStore | null>(null);

const EMPTY = {
  plans: [],
  managers: [],
  servers: [],
  deletedServers: [],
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
  deletedServers: demoDeletedServers,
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
    refetchInterval: PLATFORM_REFRESH_MS,
    refetchIntervalInBackground: false,
    notifyOnChangeProps: ["data"],
  });
  const networkReadings = useQuery({
    ...networkReadingsQuery,
    enabled: live && boot.user !== null,
  });
  const liveSessions = useQuery({
    ...liveSessionsQuery,
    enabled: live && boot.user !== null,
  });
  const currentBoot = live ? (readings.data ?? boot) : boot;
  const seed = live ? (currentBoot.data ?? EMPTY) : LOCAL;
  const savedBackups = useRef(new Map<string, { item: SavedBackup; json: string }>());
  const [plans, setPlans] = useState(seed.plans);
  const [managers, setManagers] = useState(seed.managers);
  const [rawServers, setServers] = useState(seed.servers);
  const [deletedServers, setDeleted] = useState(seed.deletedServers);
  // Without platform_db the operations of the open tab are kept here.
  const [log, setLog] = useState<LogEntry[]>(demoLog);
  // Without platform_db the forwards of the open tab; the page reads them again after each change.
  const localForwards = useRef<PortForward[]>([]);
  const [packages, setPackages] = useState(seed.packages);
  // Every account RADIUS knows: subscribers added by hand and generated cards.
  const [savedAccounts, setSubscribers] = useState(seed.subscribers);
  const [batches, setBatches] = useState(seed.batches);
  const [designs, setDesigns] = useState(seed.designs);
  // An account whose connection time is used up has ended, whatever its validity says.
  // An unchanged account keeps the same object between refreshes, so its row is not drawn again.
  const judged = useRef(new WeakMap<Subscriber, { pkg: Package | undefined; out: Subscriber }>());
  const accounts = useMemo(() => {
    const byId = new Map(packages.map((p) => [p.id, p]));
    return savedAccounts.map((s) => {
      const pkg = byId.get(s.packageId);
      const kept = judged.current.get(s);
      if (kept && kept.pkg === pkg) return kept.out;
      const out = { ...s, timeUp: usedUp(s, pkg) };
      judged.current.set(s, { pkg, out });
      return out;
    });
  }, [savedAccounts, packages]);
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
    caddy: true,
  });

  // Fresh records from the server (after sign-in or a refused save) replace the shown ones.
  const shown = useRef(boot.stamp);
  useEffect(() => {
    if (shown.current === currentBoot.stamp) return;
    shown.current = currentBoot.stamp;
    setPlans(seed.plans);
    setManagers(seed.managers);
    setServers(seed.servers);
    setDeleted(seed.deletedServers);
    setPackages(seed.packages);
    setSubscribers(seed.subscribers);
    setBatches(seed.batches);
    setDesigns(seed.designs);
    setSettings(seed.settings);
  }, [currentBoot.stamp, seed]);

  useEffect(() => {
    const data = networkReadings.data;
    // A full refresh may be newer than the latest quick snapshot.
    if (!data || networkReadings.dataUpdatedAt < readings.dataUpdatedAt) return;
    setPackages(data.packages);
    setSubscribers(data.subscribers);
    setBatches(data.batches);
  }, [networkReadings.data, networkReadings.dataUpdatedAt, readings.dataUpdatedAt]);

  // Between two full lists only who is connected changes; an older snapshot never overrides a list.
  useEffect(() => {
    const data = liveSessions.data;
    const newest = Math.max(networkReadings.dataUpdatedAt, readings.dataUpdatedAt);
    if (!data || liveSessions.dataUpdatedAt < newest) return;
    setSubscribers((list) => applyLive(list, data));
  }, [liveSessions.data, liveSessions.dataUpdatedAt, networkReadings.dataUpdatedAt, readings.dataUpdatedAt]);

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
    saveNetworkSettings: useServerFn(saveNetworkSettings),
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
    resyncServer: useServerFn(resyncServerFn),
    importAccounts: useServerFn(importAccountsFn),
    backupCatalogue: useServerFn(backupCatalogueFn),
    exportBackup: useServerFn(exportBackupFn),
    restoreBackup: useServerFn(restoreBackupFn),
    exportNetworkBackup: useServerFn(exportNetworkBackupFn),
    restoreNetworkBackup: useServerFn(restoreNetworkBackupFn),
    cleanTables: useServerFn(cleanTablesFn),
    getForwards: useServerFn(getForwards),
    createForward: useServerFn(createForwardFn),
    switchForward: useServerFn(switchForwardFn),
    deleteForward: useServerFn(deleteForwardFn),
    restartService: useServerFn(restartServiceFn),
    getLog: useServerFn(getLog),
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
          // The list is read every 30 seconds; a change shows its saved result at once.
          void queryClient.invalidateQueries({ queryKey: networkReadingsQuery.queryKey });
          return reload ? refresh() : undefined;
        })
        .catch(() => failed("تعذّر الاتصال بالخادم، لم يُحفظ التغيير."));
    },
    [live, queryClient, router],
  );

  const author = boot.user?.username ?? "admin";
  const note = useCallback(
    (action: string, target: string) => {
      if (live) return;
      setLog((list) => [
        {
          id: list.reduce((max, entry) => Math.max(max, entry.id), 0) + 1,
          at: isoSecond(),
          actor: author,
          action,
          target,
        },
        ...list,
      ]);
    },
    [live, author],
  );

  const addManager = useCallback(
    (input: NewManager, password: string) => {
      const manager: Manager = {
        ...input,
        id: managers.reduce((max, m) => Math.max(max, m.id), 0) + 1,
        suspended: false,
      };
      setManagers((list) => [...list, manager]);
      note("manager_created", manager.username);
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
    [managers, persist, note],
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
        ...NEW_SERVER,
        state: "بانتظار الربط",
        createdBy: author,
        apiPort: 20000 + Math.floor(Math.random() * 40000),
        apiEnabled: input.apiEnabled,
        snmpEnabled: input.snmpEnabled,
        snmpCommunity: input.snmpEnabled ? generateCommunity() : "",
        // On the VPS the answer of the server decides; an open tab has no server to ask.
        synced: !live,
      };
      setServers((list) => [...list, server]);
      note("server_created", server.name);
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
            apiEnabled: server.apiEnabled,
            snmpEnabled: server.snmpEnabled,
            overLimit: input.overLimit,
          },
        }),
        true,
      );
      return { ok: true, server };
    },
    [managers, plans, rawServers, persist, live, author, note],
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
        online: liveSessionCount(accounts, server.id),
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
        accounts
          .filter((s) => s.id !== input.id && s.managerId === input.managerId)
          .map((s) => s.username),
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
        ...packageActivation(packages.find((p) => p.id === input.packageId)?.validMinutes ?? 43_200, null, manager.expiresAt),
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
          : list.map((s) => (s.id === id ? { ...s, ...input, id, ...packageActivation(
              packages.find((p) => p.id === input.packageId)?.validMinutes ?? 43_200,
              s.startedAt ?? s.firstUsedAt, manager.expiresAt),
              ...(s.firstUse && s.startedAt ? { expiresAt: input.expiresAt } : {}),
              ...(input.suspended ? { onlineServerId: null, ip: null, liveSessions: [] } : {}),
            } : s)),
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
      note("batch_created", name);
      const names = new Set(
        accounts.filter((s) => s.managerId === input.managerId).map((s) => s.username),
      );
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
          firstUse: input.firstUse,
          startedAt: null,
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
    [live, managers, plans, rawServers, packages, accounts, subscribers, batches, persist, note],
  );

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
      session: {
        live,
        user: boot.user,
        label: boot.label,
        network: boot.network,
        adminHost: boot.admin,
        expired: live && boot.user !== null && readings.data?.user === null,
      },
      plans,
      managers,
      servers,
      deletedServers,
      logEntries: log,
      can: (permission) =>
        planAllows(
          boot.user,
          plans.find((p) => p.id === managers[0]?.planId),
          permission,
        ),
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
        const cut = patch.suspended === true ? { onlineServerId: null, ip: null, liveSessions: [] } : {};
        setSubscribers((list) =>
          list.map((s) => (ids.includes(s.id) ? { ...s, ...patch, ...cut } : s)),
        );
        persist((fns) => fns.patchSubscribers({ data: { ids, ...patch } }), patch.suspended === true);
      },
      disconnectSubscribers: async (ids) => {
        if (ids.length === 0) return { ok: true, done: 0 };
        if (!live) {
          const done = liveSessionCount(accounts.filter((s) => ids.includes(s.id)));
          setSubscribers((list) =>
            list.map((s) => (ids.includes(s.id) ? { ...s, onlineServerId: null, ip: null, liveSessions: [] } : s)),
          );
          return { ok: true, done };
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
        const old = managers.find((m) => m.id === id);
        if (patch.username && old && patch.username !== old.username) {
          note("manager_renamed", `${old.username} → ${patch.username}`);
        }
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
        const gone = rawServers.find((s) => s.id === id);
        setServers((list) => list.filter((s) => s.id !== id));
        // Nothing may stay tied to a router that no longer exists.
        setPackages((list) => list.map((p) => (p.serverId === id ? { ...p, serverId: null } : p)));
        setSubscribers((list) => list.map((s) => (s.serverId === id ? { ...s, serverId: null } : s)));
        if (gone && !live) {
          setDeleted((list) => [
            {
              id: gone.id,
              name: gone.name,
              ip: gone.ip,
              managerName: managers.find((m) => m.id === gone.managerId)?.name ?? "",
              deletedBy: author,
              deletedAt: isoToday(),
            },
            ...list,
          ]);
          note("server_deleted", gone.name);
        }
        persist((fns) => fns.deleteServer({ data: { id } }), true);
      },
      resyncServer: async (id) => {
        if (!live) {
          setServers((list) => list.map((s) => (s.id === id ? { ...s, synced: true, syncError: "" } : s)));
          note("server_synced", rawServers.find((s) => s.id === id)?.name ?? String(id));
          return { ok: true };
        }
        try {
          const result = await sendRef.current.resyncServer({ data: { id } });
          await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
          return result;
        } catch {
          return { ok: false, error: "تعذّر الاتصال بالخادم، لم تُنفّذ المزامنة." };
        }
      },
      importAccounts: async (input) => {
        if (live) {
          try {
            const result = await sendRef.current.importAccounts({ data: input });
            await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
            return result;
          } catch {
            return { ok: false, error: "تعذّر الاتصال بالخادم، لم تُستورد الحسابات." };
          }
        }
        const mine = new Set(accounts.filter((s) => s.managerId === input.managerId).map((s) => s.username));
        // A username belongs to its network: another network's names never stand in the way.
        const others = new Set<string>();
        const plan = importPlan(input.accounts, mine, others, input.update);
        const firstId = accounts.reduce((max, s) => Math.max(max, s.id), 0) + 1;
        const changed = new Map(plan.update.map((a) => [a.username, a]));
        setSubscribers((list) => [
          ...plan.add.map((a, i) => ({
            id: firstId + i,
            managerId: input.managerId,
            packageId: input.packageId,
            serverId: null,
            service: input.service,
            username: a.username,
            password: a.password,
            firstName: a.name || a.username,
            lastName: "",
            sessions: 1,
            mac: "",
            expiresAt: a.expiresAt ?? input.expiresAt,
            suspended: false,
            mobile: a.mobile,
            address: "",
            notes: "",
            staticIp: "",
            createdAt: isoToday(),
            batchId: null,
            lockMac: false,
            firstUse: false,
            startedAt: null,
            onlineServerId: null,
            ip: null,
            usedBytes: 0,
            usedSeconds: 0,
            firstUsedAt: null,
          })),
          ...list.map((s) => {
            const next = changed.get(s.username);
            return next && s.managerId === input.managerId
              ? {
                  ...s,
                  password: next.password,
                  packageId: input.packageId,
                  expiresAt: next.expiresAt ?? input.expiresAt,
                }
              : s;
          }),
        ]);
        note("accounts_imported", managers.find((m) => m.id === input.managerId)?.network ?? "");
        return { ok: true, added: plan.add.length, updated: plan.update.length, skipped: plan.skipped };
      },
      backupCatalogue: async (action, id) => {
        if (live) {
          try { return await sendRef.current.backupCatalogue({ data: { action, ...(id ? { id } : {}) } }); }
          catch { return { ok: false, error: "تعذّر الاتصال بالخادم." }; }
        }
        if (action === "get") {
          const record = id ? savedBackups.current.get(id) : undefined;
          return record ? { ok: true, items: [], json: record.json } : { ok: false, error: "النسخة غير موجودة." };
        }
        if (action === "delete" && id) savedBackups.current.delete(id);
        if (action === "create") {
          const owner = boot.user?.role === "manager";
          const managerId = boot.user?.role === "manager" ? boot.user.managerId : null;
          const mine = <T extends { managerId: number }>(rows: T[]) => rows.filter((r) => r.managerId === managerId);
          const file: BackupFile = { app: BACKUP_APP, version: BACKUP_VERSION, kind: owner ? "network-panel" : "panel", exportedAt: new Date().toISOString(), tables: owner
            ? { packages: mine(packages), card_batches: mine(batches), subscribers: mine(accounts), card_designs: mine(designs) }
            : { plans, managers, servers: rawServers, deleted_servers: deletedServers, packages, subscribers: accounts, card_batches: batches, card_designs: designs, settings: [settings] } };
          const json = JSON.stringify(file);
          const item: SavedBackup = { id: crypto.randomUUID(), createdAt: file.exportedAt, bytes: new Blob([json]).size, records: Object.values(file.tables).reduce((n, r) => n + r.length, 0), safety: false, kind: file.kind };
          savedBackups.current.set(item.id, { item, json });
        }
        return { ok: true, items: [...savedBackups.current.values()].map((r) => r.item).reverse() };
      },
      exportBackup: async () => {
        if (live) {
          try {
            return await sendRef.current.exportBackup();
          } catch {
            return { ok: false, error: "تعذّر الاتصال بالخادم، لم تُجهّز النسخة." };
          }
        }
        note("backup_exported", "اللوحة");
        const file: BackupFile = {
          app: BACKUP_APP,
          version: BACKUP_VERSION,
          kind: "panel",
          exportedAt: new Date().toISOString(),
          tables: {
            plans,
            managers,
            servers: rawServers,
            deleted_servers: deletedServers,
            packages,
            subscribers: accounts,
            card_batches: batches,
            card_designs: designs,
            settings: [settings],
          },
        };
        return { ok: true, json: JSON.stringify(file) };
      },
      restoreBackup: async (file, word, options = DEFAULT_RESTORE) => {
        if (word !== RESTORE_WORD) return { ok: false, error: `اكتب ${RESTORE_WORD} لتأكيد الاستعادة.` };
        const problem = backupError(file, live ? "database" : "panel");
        if (problem) return { ok: false, error: problem };
        if (live) {
          try {
            const result = await sendRef.current.restoreBackup({
              data: { json: JSON.stringify(file), word, options },
            });
            await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
            await router.invalidate();
            return result;
          } catch {
            return { ok: false, error: "تعذّر الاتصال بالخادم، لم تُنفّذ الاستعادة." };
          }
        }
        // A panel backup holds the records exactly as the pages keep them.
        const tables = combineBackupTables({ plans, managers, servers: rawServers, deleted_servers: deletedServers, packages, subscribers: accounts, card_batches: batches, card_designs: designs, settings: [settings] }, (file as BackupFile).tables, options) as {
          plans: Plan[];
          managers: Manager[];
          servers?: Server[];
          deleted_servers?: DeletedServer[];
          packages?: Package[];
          subscribers?: Subscriber[];
          card_batches?: CardBatch[];
          card_designs?: CardDesign[];
          settings?: PlatformSettings[];
        };
        setPlans(tables.plans);
        setManagers(tables.managers);
        setServers(tables.servers ?? []);
        setDeleted(tables.deleted_servers ?? []);
        setPackages(tables.packages ?? []);
        setSubscribers(tables.subscribers ?? []);
        setBatches(tables.card_batches ?? []);
        setDesigns(tables.card_designs ?? []);
        const [saved] = tables.settings ?? [];
        if (saved) setSettings(saved);
        note("backup_restored", "اللوحة");
        return { ok: true };
      },
      exportNetworkBackup: async () => {
        if (live) {
          try {
            return await sendRef.current.exportNetworkBackup();
          } catch {
            return { ok: false, error: "تعذّر الاتصال بالخادم، لم تُجهّز النسخة." };
          }
        }
        const owner = managers[0];
        if (!owner) return { ok: false, error: "الشبكة غير موجودة." };
        note("network_backup_exported", owner.network);
        const mine = <T extends { managerId: number }>(list: T[]) =>
          list.filter((row) => row.managerId === owner.id);
        const file: BackupFile = {
          app: BACKUP_APP,
          version: BACKUP_VERSION,
          kind: "network-panel",
          exportedAt: new Date().toISOString(),
          tables: {
            packages: mine(packages),
            card_batches: mine(batches),
            subscribers: mine(accounts),
            card_designs: mine(designs),
          },
        };
        return { ok: true, json: JSON.stringify(file) };
      },
      restoreNetworkBackup: async (file, word, options = DEFAULT_RESTORE) => {
        if (word !== RESTORE_WORD) return { ok: false, error: `اكتب ${RESTORE_WORD} لتأكيد الاستعادة.` };
        const problem = backupError(file, live ? "network" : "network-panel");
        if (problem) return { ok: false, error: problem };
        if (live) {
          try {
            const result = await sendRef.current.restoreNetworkBackup({
              data: { json: JSON.stringify(file), word, options },
            });
            await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
            await router.invalidate();
            return result;
          } catch {
            return { ok: false, error: "تعذّر الاتصال بالخادم، لم تُنفّذ الاستعادة." };
          }
        }
        const owner = managers[0];
        if (!owner) return { ok: false, error: "الشبكة غير موجودة." };
        const tables = combineBackupTables({ packages: packages.filter((r) => r.managerId === owner.id), subscribers: accounts.filter((r) => r.managerId === owner.id), card_batches: batches.filter((r) => r.managerId === owner.id), card_designs: designs.filter((r) => r.managerId === owner.id) }, (file as BackupFile).tables, options) as {
          packages: Package[];
          card_batches: CardBatch[];
          subscribers: Subscriber[];
          card_designs: CardDesign[];
        };
        const clash = restoreConflicts(
          tables.subscribers.map((s) => s.username),
          // Usernames belong to their network; only the server knows when they cannot yet.
          [],
        );
        if (clash.length > 0) {
          return {
            ok: false,
            error: `لم تُنفّذ الاستعادة: ${clash.length} اسم مستخدم في النسخة مستخدم الآن في شبكة أخرى.`,
          };
        }
        const others = <T extends { managerId: number }>(list: T[]) =>
          list.filter((row) => row.managerId !== owner.id);
        const own = <T extends { managerId: number }>(list: T[]) =>
          list.map((row) => ({ ...row, managerId: owner.id }));
        setPackages((list) => [...others(list), ...own(tables.packages)]);
        setBatches((list) => [...own(tables.card_batches), ...others(list)]);
        setSubscribers((list) => [...own(tables.subscribers), ...others(list)]);
        setDesigns((list) => [...own(tables.card_designs), ...others(list)]);
        note("network_backup_restored", owner.network);
        return { ok: true };
      },
      cleanTables: async (task, days) => {
        if (!live) {
          note("tables_cleaned", task);
          return { ok: true, deleted: 0 };
        }
        try {
          return await sendRef.current.cleanTables({ data: { task, days } });
        } catch {
          return { ok: false, error: "تعذّر الاتصال بالخادم، لم تُنفّذ المهمة." };
        }
      },
      loadForwards: async () => {
        if (!live) return { ok: true, forwards: localForwards.current };
        try {
          return await sendRef.current.getForwards();
        } catch {
          return { ok: false, error: UNREACHABLE };
        }
      },
      addForward: async (draft) => {
        if (live) return sendRef.current.createForward({ data: draft }).catch(() => NOT_SENT);
        const taken = localForwards.current;
        const problem = forwardProblem(draft, taken);
        if (problem) return { ok: false, error: problem };
        const port = draft.externalPort || pickForwardPort(draft.protocol, taken);
        if (!port) return { ok: false, error: "كل بورتات النطاق مستخدمة. احذف توجيهاً قديماً." };
        localForwards.current = [
          ...taken,
          {
            ...draft,
            id: taken.reduce((max, f) => Math.max(max, f.id), 0) + 1,
            externalPort: port,
            enabled: true,
            expiresAt: forwardExpiry(draft.autoMinutes, Date.now()),
          },
        ];
        note("forward_saved", `${draft.protocol}/${port} → ${draft.internalPort}`);
        return { ok: true };
      },
      switchForward: async (id, enabled) => {
        if (live) return sendRef.current.switchForward({ data: { id, enabled } }).catch(() => NOT_SENT);
        localForwards.current = localForwards.current.map((f) =>
          f.id === id
            ? { ...f, enabled, expiresAt: enabled ? forwardExpiry(f.autoMinutes, Date.now()) : null }
            : f,
        );
        note(enabled ? "forward_on" : "forward_off", String(id));
        return { ok: true };
      },
      removeForward: async (id) => {
        if (live) return sendRef.current.deleteForward({ data: { id } }).catch(() => NOT_SENT);
        localForwards.current = localForwards.current.filter((f) => f.id !== id);
        note("forward_deleted", String(id));
        return { ok: true };
      },
      restartService: async (unit) => {
        if (live) return sendRef.current.restartService({ data: { unit } }).catch(() => NOT_SENT);
        note("service_restarted", unit);
        return { ok: true };
      },
      loadLog: async () => {
        if (!live) return { ok: true, entries: log };
        try {
          return await sendRef.current.getLog();
        } catch {
          return { ok: false, error: "تعذّر الاتصال بالخادم، لم يُقرأ السجل." };
        }
      },
      savePlan: (plan) => {
        note("plan_saved", plan.name);
        setPlans((list) =>
          list.some((p) => p.id === plan.id)
            ? list.map((p) => (p.id === plan.id ? plan : p))
            : [...list, plan],
        );
        persist((fns) => fns.savePlan({ data: plan }));
      },
      saveNetworkSettings: async (next) => {
        const owner = managers[0];
        if (!owner) return { ok: false, error: "الشبكة غير موجودة." };
        const problem = networkSettingsError(next);
        if (problem) return { ok: false, error: problem };
        if (live) {
          const result = await sendRef.current.saveNetworkSettings({ data: next });
          await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
          await router.invalidate();
          return result;
        }
        setManagers((list) => list.map((m) => (m.id === owner.id ? { ...m, ...next } : m)));
        return { ok: true };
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
      rawServers,
      deletedServers,
      log,
      note,
      author,
      router,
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
