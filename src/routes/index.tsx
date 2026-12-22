import { createFileRoute, redirect } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { Overview } from "@/components/dashboard/overview";
import { getNetworkLabel } from "@/lib/host.functions";

export const Route = createFileRoute("/")({
  // A network's own address (riyadh.karty.tech) opens its login page, never the administration home.
  beforeLoad: async () => {
    const { label } = await getNetworkLabel();
    if (label) throw redirect({ to: "/login" });
  },
  head: () =>
    pageHead(
      "الرئيسية",
      "لوحة إدارة RADIUS وسيرفرات MikroTik: المدراء، السيرفرات والمشتركون في لمحة واحدة.",
    ),
  component: Overview,
});
