import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { periodSearch, type PeriodSearch } from "@/components/dashboard/insights";
import { CustomerPage } from "@/components/dashboard/pages";

export const Route = createFileRoute("/customers")({
  // The period of the card figures lives in the address.
  validateSearch: (search: Record<string, unknown>): PeriodSearch => periodSearch(search),
  head: () => pageHead("لوحة صاحب الشبكة", "لوحة صاحب الشبكة: سيرفراته ومشتركوه فقط."),
  component: CustomerPage,
});
