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
