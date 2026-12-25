import { createFileRoute } from "@tanstack/react-router";
import { CardStatsPage } from "@/components/dashboard/card-stats";
import { pageHead } from "@/components/dashboard/head";
import { periodSearch, type PeriodSearch } from "@/components/dashboard/insights";

export const Route = createFileRoute("/card-stats")({
  // The period of the card figures lives in the address.
  validateSearch: (search: Record<string, unknown>): PeriodSearch => periodSearch(search),
  head: () =>
    pageHead("إحصائيات البطاقات", "ما وُلّد وشُبك وانتهى من البطاقات في الفترة التي تختارها."),
  component: CardStatsPage,
});
