import {
  clearSession,
  getRequestHeader,
  getSession,
  updateSession,
} from "@tanstack/react-start/server";
import {
  SESSION_IDLE_MINUTES,
  isAdminHost,
  subdomainFromHost,
  sessionCookiePolicy,
  type SessionUser,
} from "@/components/dashboard/rules";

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
    sessionHeader: false as const,
    cookie: sessionCookiePolicy(
      getRequestHeader("host") ?? "",
      getRequestHeader("x-forwarded-proto"),
    ),
  };
}

/** Network label of the address the request came to, null on the platform's own addresses. */
export const requestLabel = () =>
  subdomainFromHost(getRequestHeader("host") ?? "", process.env["PLATFORM_DOMAIN"] ?? "karty.tech");

/** True when the request came to the administration's own address. */
export const requestIsAdmin = () =>
  isAdminHost(getRequestHeader("host") ?? "", process.env["PLATFORM_DOMAIN"] ?? "karty.tech");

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
  // The administration signs in on its own address, a manager only on his network's address.
  if (user.role === "admin" ? !requestIsAdmin() : requestLabel() !== user.subdomain) return null;
  // Every request of an active account pushes the idle limit forward (at most once a minute).
  if (ttl - (exp - now) > 60_000) {
    await updateSession<SessionData>(config, { user, ttl, exp: now + ttl });
  }
  return user;
}

export async function startSession(user: SessionUser): Promise<void> {
  const ttl = SESSION_IDLE_MINUTES * 60_000;
  await updateSession<SessionData>(sessionConfig(), { user, ttl, exp: Date.now() + ttl });
}

export async function endSession(): Promise<void> {
  await clearSession(sessionConfig());
}
