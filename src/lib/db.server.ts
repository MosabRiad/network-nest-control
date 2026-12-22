import postgres from "postgres";

let client: postgres.Sql | undefined;

/** True on the VPS, where /etc/karty/karty.env names platform_db. */
export const hasDatabase = () => Boolean(process.env["PLATFORM_DATABASE_URL"]);

/**
 * One small pool for the Node process on the VPS. Created on first use, never
 * at module scope, and only when PLATFORM_DATABASE_URL is set.
 */
export function db(): postgres.Sql {
  const url = process.env["PLATFORM_DATABASE_URL"];
  if (!url) throw new Error("PLATFORM_DATABASE_URL is not set");
  client ??= postgres(url, { max: 5, idle_timeout: 30, connect_timeout: 10, onnotice: () => {} });
  return client;
}

let radiusClient: postgres.Sql | undefined;

/** True when the server also names radius_db, the database FreeRADIUS reads. */
export const hasRadius = () => Boolean(process.env["RADIUS_DATABASE_URL"]);

/** The pool for radius_db (radcheck, radreply, radacct). Created on first use. */
export function radiusDb(): postgres.Sql {
  const url = process.env["RADIUS_DATABASE_URL"];
  if (!url) throw new Error("RADIUS_DATABASE_URL is not set");
  radiusClient ??= postgres(url, { max: 3, idle_timeout: 30, connect_timeout: 10, onnotice: () => {} });
  return radiusClient;
}
