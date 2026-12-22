import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { subdomainFromHost } from "@/components/dashboard/rules";

/**
 * Which network's address the visitor opened (riyadh.karty.tech -> "riyadh"),
 * or null on the platform's own addresses. Reads only the request's own host.
 */
export const getNetworkLabel = createServerFn({ method: "GET" }).handler(async () => {
  const domain = process.env["PLATFORM_DOMAIN"] ?? "karty.tech";
  return { label: subdomainFromHost(getRequestHeader("host") ?? "", domain) };
});
