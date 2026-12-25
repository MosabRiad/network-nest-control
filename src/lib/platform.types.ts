import type { PlatformSettings } from "@/components/dashboard/data";
import type {
  CardBatch,
  CardDesign,
  Credentials,
  DeletedServer,
  LogEntry,
  PortForward,
  Manager,
  Package,
  Plan,
  Server,
  SessionUser,
  Subscriber,
  SubscriberState,
} from "@/components/dashboard/rules";

export type PlatformData = {
  plans: Plan[];
  managers: Manager[];
  servers: Server[];
  /** Routers deleted for good, for the administration's record. */
  deletedServers: DeletedServer[];
  packages: Package[];
  subscribers: Subscriber[];
  batches: CardBatch[];
  designs: CardDesign[];
  settings: PlatformSettings;
};

/**
 * What every page starts from. "local": no accounts database is configured, so
 * records live in the open tab. "database": records and sign-in come from platform_db.
 */
export type Boot = {
  mode: "local" | "database";
  /** Network label of the address that was opened (riyadh.karty.tech -> "riyadh"). */
  label: string | null;
  /** True on the administration's own address (admin.karty.tech). */
  admin: boolean;
  /** Name of that network, when the label belongs to one. */
  network: string | null;
  user: SessionUser | null;
  data: PlatformData | null;
  /** Changes on every load, so the pages know fresh records arrived. */
  stamp: number;
};

export type CredentialsResult =
  | { ok: true; cred: Credentials }
  | { ok: false; error: string };
export type ImportResult =
  | { ok: true; added: number; updated: number; skipped: number }
  | { ok: false; error: string };
export type BackupResult = { ok: true; json: string } | { ok: false; error: string };
export type LogResult = { ok: true; entries: LogEntry[] } | { ok: false; error: string };
/** `deleted` is how many rows one cleaning task removed. */
export type CleanResult = { ok: true; deleted: number } | { ok: false; error: string };
export type ForwardsResult = { ok: true; forwards: PortForward[] } | { ok: false; error: string };
export type SaveResult = { ok: true } | { ok: false; error: string };
export type SignInResult = { ok: true; role: SessionUser["role"] } | { ok: false; error: string };

export type ServiceState = {
  freeradius: boolean;
  accounting: boolean;
  tunnel: boolean;
  ipsec: boolean;
  database: boolean;
  web: boolean;
  caddy: boolean;
};
/** Readings of the VPS itself. Percentages are whole numbers from 0 to 100. */
export type HostStatus = {
  cpu: number;
  cores: number;
  /** Load averages of the last 1, 5 and 15 minutes. */
  load: [number, number, number];
  ram: number;
  ramUsedBytes: number;
  ramTotalBytes: number;
  disk: number;
  diskUsedBytes: number;
  diskTotalBytes: number;
  uptimeSeconds: number;
  services: ServiceState;
};

/** `done` is how many open sessions the routers were told to end. */
export type DisconnectResult = { ok: true; done: number } | { ok: false; error: string };

/** A subscriber's own view of his account on the public usage page. */
export type UsageResult =
  | {
      ok: true;
      name: string;
      state: SubscriberState;
      speed: string;
      usedBytes: number;
      expiresAt: string;
    }
  | { ok: false; error: string };
