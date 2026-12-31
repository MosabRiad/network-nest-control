import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { readUser, requestIsAdmin, requestLabel } from "./auth.server";
import { hasDatabase } from "./db.server";
import { readHostStatus } from "./host.server";
import * as platform from "./platform.server";
import * as designs from "./designs.server";
import * as network from "./subscribers.server";
import * as networkBackup from "./network-backup.server";
import { cleanTables as runCleaner } from "./cleaner.server";
import * as forwards from "./forwards.server";
import type {
  BackupResult,
  CleanResult,
  Boot,
  CredentialsResult,
  ImportResult,
  LogResult,
  DisconnectResult,
  ForwardsResult,
  HostStatus,
  SaveResult,
  SignInResult,
  UsageResult,
} from "./platform.types";

const NO_DATABASE = "قاعدة بيانات المنصة غير متصلة على هذا الخادم.";
const offline = (): SaveResult => ({ ok: false, error: NO_DATABASE });

const label = z.string().regex(/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** When an account ends: a day it works through, or an exact UTC minute. */
const expiry = z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/);
const password = z.string().min(8).max(128);
const text = (max: number) => z.string().trim().min(1).max(max);
const id = z.number().int().positive();

/** Who is signed in, which network's address was opened, and the records that account may see. */
export const getBoot = createServerFn({ method: "GET" }).handler(async (): Promise<Boot> => {
  setResponseHeader("Cache-Control", "no-store");
  const network = requestLabel();
  if (!hasDatabase()) {
    return {
      mode: "local",
      label: network,
      admin: false,
      network: null,
      user: null,
      data: null,
      stamp: 0,
    };
  }
  let user = await readUser();
  const data = user ? await platform.loadData(user) : null;
  if (user && !data) {
    await platform.signOut();
    user = null;
  }
  return {
    mode: "database",
    label: network,
    admin: requestIsAdmin(),
    network: network ? await platform.networkName(network) : null,
    user,
    data,
    stamp: Date.now(),
  };
});

/** Frequent account readings do not probe routers or reload platform configuration. */
export const getNetworkReadings = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  if (!hasDatabase()) return null;
  const user = await readUser();
  if (!user) return null;
  return network.loadNetworkData(user.role === "manager" ? user.managerId : null);
});

/** Who is connected now, asked every few seconds: open sessions only, nothing is written. */
export const getLiveSessions = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  if (!hasDatabase()) return null;
  const user = await readUser();
  if (!user) return null;
  return network.loadLiveSessions(user.role === "manager" ? user.managerId : null);
});

export const signIn = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        username: z.string().trim().min(1).max(64),
        password: z.string().min(1).max(128),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<SignInResult> => {
    if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
    return platform.signIn(data.username, data.password);
  });

export const signOut = createServerFn({ method: "POST" }).handler(async () => {
  if (hasDatabase()) await platform.signOut();
  return { ok: true };
});

export const saveNetworkSettings = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        idleMinutes: z.number().int().min(0).max(1440),
        endHour: z.number().int().min(0).max(23).nullable(),
        cardDeleteDays: z.number().int().min(1).max(365),
        cardQuotaDeleteDays: z.number().int().min(1).max(365),
        purgeHistory: z.boolean(),
      })
      .parse(d),
  )
  .handler(({ data }) => (hasDatabase() ? platform.saveNetworkSettings(data) : offline()));

export const createManager = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        id,
        name: text(80),
        username: z.string().regex(/^[a-z0-9._-]{3,32}$/),
        network: text(80),
        subdomain: label,
        planId: text(60),
        expiresAt: day,
        password,
      })
      .parse(d),
  )
  .handler(({ data }) => (hasDatabase() ? platform.createManager(data) : offline()));

export const updateManager = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        id,
        username: z
          .string()
          .regex(/^[a-z0-9._-]{3,32}$/)
          .optional(),
        planId: text(60).optional(),
        expiresAt: day.optional(),
        suspended: z.boolean().optional(),
        subdomain: label.optional(),
        password: password.optional(),
      })
      .parse(d),
  )
  .handler(({ data }) => {
    if (!hasDatabase()) return offline();
    const patch: platform.ManagerPatch = {};
    if (data.username !== undefined) patch.username = data.username;
    if (data.planId !== undefined) patch.planId = data.planId;
    if (data.expiresAt !== undefined) patch.expiresAt = data.expiresAt;
    if (data.suspended !== undefined) patch.suspended = data.suspended;
    if (data.subdomain !== undefined) patch.subdomain = data.subdomain;
    if (data.password !== undefined) patch.password = data.password;
    return platform.updateManager(data.id, patch);
  });

export const createServer = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        id,
        managerId: id,
        name: z.string().regex(/^[A-Za-z0-9._-]{3,40}$/),
        ip: z.string().max(15),
        routeros: z.enum(["v6", "v7"]),
        tunnel: z.enum(["l2tp", "sstp"]),
        model: text(60),
        apiPort: z.number().int().min(1024).max(65535),
        apiEnabled: z.boolean(),
        snmpEnabled: z.boolean(),
        overLimit: z.boolean(),
      })
      .parse(d),
  )
  .handler(({ data }) => (hasDatabase() ? platform.createServer(data) : offline()));

/** A router's saved secrets, for the administration only; `renew` draws new ones. */
export const getServerCredentials = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id, renew: z.boolean() }).parse(d))
  .handler(async ({ data }): Promise<CredentialsResult> => {
    setResponseHeader("Cache-Control", "no-store");
    if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
    return platform.serverCredentials(data.id, data.renew);
  });

export const updateServerState = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ id, state: z.enum(["مقبول", "بانتظار الربط", "موقوف"]) }).parse(d),
  )
  .handler(({ data }) =>
    hasDatabase() ? platform.updateServerState(data.id, data.state) : offline(),
  );

/** Registers the router on the VPS again from its saved keys. */
export const resyncServer = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id }).parse(d))
  .handler(({ data }) => (hasDatabase() ? platform.resyncServer(data.id) : offline()));

export const deleteServer = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id }).parse(d))
  .handler(({ data }) => (hasDatabase() ? platform.deleteServer(data.id) : offline()));

export const savePlan = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        id: text(60),
        name: text(60),
        maxActiveSubscribers: z.number().int().min(0).max(10_000_000),
        maxServers: z.number().int().min(0).max(100_000),
        blockNewAtLimit: z.boolean(),
        permissions: z
          .object({
            disconnect: z.boolean(),
            cards: z.boolean(),
            deleteAccounts: z.boolean(),
            packages: z.boolean(),
            designs: z.boolean(),
            nas: z.boolean(),
          })
          .partial()
          .optional(),
      })
      .parse(d),
  )
  .handler(({ data }) => {
    if (!hasDatabase()) return offline();
    const { permissions, ...plan } = data;
    const allowed: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(permissions ?? {})) {
      if (value !== undefined) allowed[key] = value;
    }
    return platform.savePlan({ ...plan, permissions: allowed });
  });

export const saveSettings = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        platformName: text(60),
        domain: text(120),
        vpsIp: text(45),
        timezone: text(60),
        vpnHost: text(120),
        sstpPort: z.number().int().min(1).max(65535),
        ipsecSecret: z.string().max(128),
        radiusIp: text(45),
        coaPort: z.number().int().min(1).max(65535),
        interim: text(10),
        defaultTunnel: z.enum(["l2tp", "sstp"]),
        sessionMinutes: z.number().int().min(1).max(1440),
        lockAfterAttempts: z.number().int().min(1).max(50),
        twoFactor: z.boolean(),
        backupSchedule: text(20),
        sessionLogDays: z.number().int().min(1).max(3650),
      })
      .parse(d),
  )
  .handler(({ data }) => (hasDatabase() ? platform.saveSettings(data) : offline()));

export const savePackage = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        id: id.nullable(),
        managerId: id,
        name: text(60),
        downMbps: z.number().min(0).max(10_000),
        upMbps: z.number().min(0).max(10_000),
        validMinutes: z.number().int().min(1).max(5_256_000),
        timeMinutes: z.number().int().min(0).max(5_256_000),
        idleMinutes: z.number().int().min(0).max(1440).default(0),
        serverId: id.nullable(),
        price: z.number().min(0).max(1_000_000_000),
      })
      .parse(d),
  )
  .handler(({ data }) => (hasDatabase() ? network.savePackage(data) : offline()));

export const createBatch = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        managerId: id,
        name: text(60),
        packageId: id,
        serverId: id.nullable(),
        service: z.enum(["any", "hotspot", "pppoe"]),
        price: z.number().min(0).max(1_000_000_000),
        sessions: z.number().int().min(1).max(50),
        count: z.number().int().min(1).max(1000),
        prefix: z.string().regex(/^[A-Za-z0-9._-]{0,12}$/),
        userLength: z.number().int().min(4).max(10),
        passLength: z.number().int().min(2).max(7),
        charset: z.enum(["digits", "mixed"]),
        samePassword: z.boolean(),
        fixedPassword: z.string().max(7),
        lockMac: z.boolean(),
        firstUse: z.boolean(),
        expiresAt: expiry,
      })
      .parse(d),
  )
  .handler(({ data }) => (hasDatabase() ? network.createBatch(data) : offline()));

export const deleteBatch = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id }).parse(d))
  .handler(({ data }) => (hasDatabase() ? network.deleteBatch(data.id) : offline()));

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const fieldLayout = z.object({
  show: z.boolean(),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  size: z.number().min(3).max(40),
  color,
});

export const saveDesign = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        id: id.nullable(),
        managerId: id,
        name: text(60),
        width: z.number().int().min(20).max(297),
        height: z.number().int().min(12).max(297),
        background: color,
        // A new picture arrives as a data address; anything else keeps the saved one, "" removes it.
        image: z.string().max(600_000),
        labels: z.boolean(),
        currency: z.string().max(8),
        fields: z.object({
          network: fieldLayout,
          package: fieldLayout,
          username: fieldLayout,
          password: fieldLayout,
          price: fieldLayout,
          time: fieldLayout,
        }),
        sheet: z.object({
          columns: z.number().int().min(0).max(12),
          rows: z.number().int().min(0).max(30),
          landscape: z.boolean(),
          margin: z.number().int().min(0).max(30),
          gap: z.number().int().min(0).max(20),
          cutLines: z.boolean(),
        }),
      })
      .parse(d),
  )
  .handler(({ data }) => (hasDatabase() ? designs.saveDesign(data) : offline()));

export const deleteDesign = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id }).parse(d))
  .handler(({ data }) => (hasDatabase() ? designs.deleteDesign(data.id) : offline()));

export const deletePackage = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id }).parse(d))
  .handler(({ data }) => (hasDatabase() ? network.deletePackage(data.id) : offline()));

export const saveSubscriber = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        id: id.nullable(),
        managerId: id,
        packageId: id,
        serverId: id.nullable(),
        service: z.enum(["any", "hotspot", "pppoe"]),
        username: z.string().regex(/^[A-Za-z0-9._@-]{4,10}$/),
        password: z.string().regex(/^[\x21-\x7e]{2,7}$/),
        firstName: text(60),
        lastName: z.string().trim().max(60),
        sessions: z.number().int().min(1).max(50),
        mac: z.string().max(17),
        expiresAt: expiry,
        suspended: z.boolean(),
        mobile: z.string().max(30),
        address: z.string().max(200),
        notes: z.string().max(1000),
        staticIp: z.string().max(15),
      })
      .parse(d),
  )
  .handler(({ data }) => (hasDatabase() ? network.saveSubscriber(data) : offline()));

const ids = z.array(id).min(1).max(10_000);

export const patchSubscribers = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ ids, suspended: z.boolean().optional(), expiresAt: expiry.optional() }).parse(d),
  )
  .handler(({ data }) => {
    if (!hasDatabase()) return offline();
    const patch: { suspended?: boolean; expiresAt?: string } = {};
    if (data.suspended !== undefined) patch.suspended = data.suspended;
    if (data.expiresAt !== undefined) patch.expiresAt = data.expiresAt;
    return network.patchSubscribers(data.ids, patch);
  });

export const deleteSubscribers = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ids }).parse(d))
  .handler(({ data }) => (hasDatabase() ? network.deleteSubscribers(data.ids) : offline()));

/** Ends the open sessions of the chosen accounts on their routers, at once. */
export const disconnectSubscribers = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ids }).parse(d))
  .handler(async ({ data }): Promise<DisconnectResult> => {
    if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
    return network.disconnectSubscribers(data.ids);
  });

/** Public: a subscriber reads his own usage with his username and password. */
export const lookupUsage = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({ username: z.string().trim().min(1).max(32), password: z.string().min(1).max(64) })
      .parse(d),
  )
  .handler(async ({ data }): Promise<UsageResult> => {
    setResponseHeader("Cache-Control", "no-store");
    if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
    return network.lookupUsage(data.username, data.password);
  });

/**
 * Readings of the VPS itself. A network's owner sees the processor, disk and uptime on his
 * dashboard; which services run stays with the administration.
 */
export const getHostStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<HostStatus | null> => {
    setResponseHeader("Cache-Control", "no-store");
    if (!hasDatabase()) return null;
    const user = await readUser();
    if (!user) return null;
    const status = await readHostStatus();
    if (user.role === "admin") return status;
    return {
      ...status,
      ram: 0,
      ramUsedBytes: 0,
      ramTotalBytes: 0,
      services: { freeradius: true, accounting: true, tunnel: true, ipsec: true, database: true, web: true, caddy: true },
    };
  },
);

/** The last operations, for the administration only. */
export const getLog = createServerFn({ method: "GET" }).handler(async (): Promise<LogResult> => {
  setResponseHeader("Cache-Control", "no-store");
  if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
  return platform.readLog();
});

/** Every record of the platform as one backup file, for the administration only. */
export const exportBackup = createServerFn({ method: "POST" }).handler(
  async (): Promise<BackupResult> => {
    setResponseHeader("Cache-Control", "no-store");
    if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
    return platform.exportBackup();
  },
);

/** Replaces every record with a backup file's; `word` must be RESTORE. */
export const restoreBackup = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        options: z.object({ clear: z.boolean(), keep: z.array(z.enum(["subscribers", "cards", "packages", "servers", "managers", "designs"])) }).optional(),
        word: z.string().max(20),
        json: z.string().max(50_000_000),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<SaveResult> => {
    if (!hasDatabase()) return offline();
    let file: unknown;
    try {
      file = JSON.parse(data.json);
    } catch {
      return { ok: false, error: "ملف JSON غير صالح." };
    }
    return platform.restoreBackup(file, data.word, data.options);
  });

/** Accounts of another RADIUS system, added to one network by the administration. */
export const importAccounts = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        managerId: id,
        packageId: id,
        service: z.enum(["any", "hotspot", "pppoe"]),
        expiresAt: expiry,
        update: z.boolean(),
        accounts: z
          .array(
            z.object({
              username: z.string().regex(/^[A-Za-z0-9._@-]{4,10}$/),
              password: z.string().regex(/^[\x21-\x7e]{2,7}$/),
              name: z.string().max(120),
              mobile: z.string().max(60),
              expiresAt: expiry.nullable(),
            }),
          )
          .min(1)
          .max(5000),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<ImportResult> => {
    if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
    return network.importAccounts(data);
  });

/** The last operations on the signed-in manager's own network. */
export const getNetworkLog = createServerFn({ method: "GET" }).handler(
  async (): Promise<LogResult> => {
    setResponseHeader("Cache-Control", "no-store");
    if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
    return platform.readNetworkLog();
  },
);

/** One network's records as a backup file, for its own manager. */
export const exportNetworkBackup = createServerFn({ method: "POST" }).handler(
  async (): Promise<BackupResult> => {
    setResponseHeader("Cache-Control", "no-store");
    if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
    return networkBackup.exportNetworkBackup();
  },
);

/** Replaces the signed-in network's records with a backup file's; `word` must be RESTORE. */
export const restoreNetworkBackup = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ word: z.string().max(20), json: z.string().max(50_000_000), options: z.object({ clear: z.boolean(), keep: z.array(z.enum(["subscribers", "cards", "packages", "servers", "managers", "designs"])) }).optional() }).parse(d),
  )
  .handler(async ({ data }): Promise<SaveResult> => {
    if (!hasDatabase()) return offline();
    let file: unknown;
    try {
      file = JSON.parse(data.json);
    } catch {
      return { ok: false, error: "ملف JSON غير صالح." };
    }
    return networkBackup.restoreNetworkBackup(file, data.word, data.options);
  });

/** One task of the table cleaner, for the administration only. */
export const cleanTables = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        task: z.enum(["sessions", "log", "leftovers"]),
        days: z.number().int().min(7).max(3650),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<CleanResult> => {
    if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
    return runCleaner(data.task, data.days);
  });

/** The administration's port forwards to routers behind the tunnel. */
export const getForwards = createServerFn({ method: "GET" }).handler(
  async (): Promise<ForwardsResult> => {
    setResponseHeader("Cache-Control", "no-store");
    if (!hasDatabase()) return { ok: false, error: NO_DATABASE };
    return forwards.listForwards();
  },
);

export const createForward = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        serverId: id,
        protocol: z.enum(["tcp", "udp"]),
        externalPort: z.number().int().min(0).max(65535),
        internalPort: z.number().int().min(1).max(65535),
        autoMinutes: z.number().int().min(0).max(10080),
      })
      .parse(d),
  )
  .handler(({ data }) => (hasDatabase() ? forwards.createForward(data) : offline()));

export const switchForward = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id, enabled: z.boolean() }).parse(d))
  .handler(({ data }) => (hasDatabase() ? forwards.switchForward(data.id, data.enabled) : offline()));

export const deleteForward = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id }).parse(d))
  .handler(({ data }) => (hasDatabase() ? forwards.deleteForward(data.id) : offline()));

/** Restart of one VPS service, for the administration only; there is no stop. */
export const restartService = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ unit: z.enum(["freeradius", "xl2tpd", "ipsec", "caddy"]) }).parse(d))
  .handler(({ data }) => (hasDatabase() ? forwards.restartService(data.unit) : offline()));

export const backupCatalogue = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ action: z.enum(["list", "create", "get", "delete"]), id: z.string().max(36).optional() }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { catalogue, storeBackup } = await import("./backup-catalogue.server");
    if (!hasDatabase()) return { ok: false as const, error: NO_DATABASE };
    if (data.action === "create") {
      const { readUser } = await import("./auth.server");
      const user = await readUser();
      const result = user?.role === "admin" ? await platform.exportBackup() : await networkBackup.exportNetworkBackup();
      if (!result.ok) return result;
      try { await storeBackup(result.json); } catch { return { ok: false as const, error: "تعذّر حفظ النسخة. تحقق من مساحة الخادم وصلاحيات مجلد النسخ وحد 100 نسخة." }; }
      return catalogue("list");
    }
    return catalogue(data.action, data.id);
  });
