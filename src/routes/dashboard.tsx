import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { periodSearch, type PeriodSearch } from "@/components/dashboard/insights";
import { Overview } from "@/components/dashboard/overview";

export const Route = createFileRoute("/dashboard")({
  // The period of the card figures lives in the address.
  validateSearch: (search: Record<string, unknown>): PeriodSearch => periodSearch(search),
  head: () =>
    pageHead(
      "لوحة الإدارة",
      "لوحة إدارة RADIUS وسيرفرات MikroTik: المدراء، السيرفرات والمشتركون في لمحة واحدة.",
    ),
  component: Overview,
});
