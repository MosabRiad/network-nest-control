import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { SubscribersPage } from "@/components/dashboard/subscribers";

export const Route = createFileRoute("/subscribers")({
  // The open view (overview, online, active, suspended, expired) lives in the address.
  validateSearch: (search: Record<string, unknown>): { tab?: string } => {
    const tab = search["tab"];
    return typeof tab === "string" ? { tab } : {};
  },
  head: () =>
    pageHead("المشتركون", "مشتركو Hotspot و PPPoE لكل شبكة: إضافة وتجديد وإيقاف وحالة الاتصال."),
  component: SubscribersPage,
});
