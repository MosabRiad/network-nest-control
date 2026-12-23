import type { PlatformSettings } from "@/components/dashboard/data";
import type {
  CardBatch,
  CardDesign,
  Credentials,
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
export type SaveResult = { ok: true } | { ok: false; error: string };
export type SignInResult = { ok: true; role: SessionUser["role"] } | { ok: false; error: string };

export type ServiceState = { freeradius: boolean; accounting: boolean; tunnel: boolean };
export type HostStatus = {
  cpu: number;
  ram: number;
  disk: number;
  uptimeDays: number;
  services: ServiceState;
};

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
