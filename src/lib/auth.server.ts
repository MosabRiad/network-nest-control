import {
  clearSession,
  getRequestHeader,
  getSession,
  updateSession,
} from "@tanstack/react-start/server";
import { subdomainFromHost, type SessionUser } from "@/components/dashboard/rules";

type SessionData = { user?: SessionUser; exp?: number; ttl?: number };

// Built per request: the secret is read from the environment, never at module scope.
function sessionConfig() {
  const password = process.env["SESSION_SECRET"];
  if (!password || password.length < 32) {
    throw new Error("SESSION_SECRET is missing or shorter than 32 characters");
  }
  return {
    password,
    name: "karty-session",
    maxAge: 60 * 60 * 24 * 7,
    cookie: {
      httpOnly: true,
      // Caddy sets this header itself; plain HTTP is only the local port behind it.
      secure: getRequestHeader("x-forwarded-proto") === "https",
      sameSite: "lax" as const,
      path: "/",
    },
  };
}

/** Network label of the address the request came to, null on the platform's own addresses. */
export const requestLabel = () =>
  subdomainFromHost(
    getRequestHeader("host") ?? "",
    process.env["PLATFORM_DOMAIN"] ?? "karty.tech",
  );

/** The signed-in account, or null. The cookie is encrypted, so its content is the server's own. */
export async function readUser(): Promise<SessionUser | null> {
  const config = sessionConfig();
  const { user, exp, ttl } = (await getSession<SessionData>(config)).data;
  if (!user || !exp || !ttl) return null;
  const now = Date.now();
  if (exp < now) {
    await clearSession(config);
    return null;
  }
  // The administration signs in on the main address, a manager only on his network's address.
  const label = requestLabel();
  if (user.role === "admin" ? label !== null : label !== user.subdomain) return null;
  // Keep an active session alive: extend it once half of its time has passed.
  if (exp - now < ttl / 2) await updateSession<SessionData>(config, { user, ttl, exp: now + ttl });
  return user;
}

export async function startSession(user: SessionUser, minutes: number): Promise<void> {
  const ttl = Math.max(5, minutes) * 60_000;
  await updateSession<SessionData>(sessionConfig(), { user, ttl, exp: Date.now() + ttl });
}

export async function endSession(): Promise<void> {
  await clearSession(sessionConfig());
}
