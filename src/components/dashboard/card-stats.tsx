import { useNavigate, useSearch } from "@tanstack/react-router";
import { CardInsights } from "./insights";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";

/** The card figures by period, on a page of their own. */
export function CardStatsPage() {
  const { cards } = useDemo();
  const search = useSearch({ from: "/card-stats" });
  const navigate = useNavigate({ from: "/card-stats" });
  return (
    <DashboardShell title="إحصائيات البطاقات">
      <PageHeading
        title="إحصائيات البطاقات"
        description="ما وُلّد وشُبك وانتهى من البطاقات، لليوم أو لأي فترة تختارها."
      />
      <CardInsights
        cards={cards}
        search={search}
        onSearch={(next) => void navigate({ to: ".", search: next, replace: true, resetScroll: false })}
      />
    </DashboardShell>
  );
}
