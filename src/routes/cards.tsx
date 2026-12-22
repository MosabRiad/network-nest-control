import { createFileRoute } from "@tanstack/react-router";
import { CardsPage } from "@/components/dashboard/cards";
import { pageHead } from "@/components/dashboard/head";

export const Route = createFileRoute("/cards")({
  // The opened batch and its filter (new, used, expired, suspended) live in the address.
  validateSearch: (search: Record<string, unknown>): { batch?: number; tab?: string } => {
    const batch = Number(search["batch"]);
    const tab = search["tab"];
    return {
      ...(Number.isInteger(batch) && batch > 0 ? { batch } : {}),
      ...(typeof tab === "string" ? { tab } : {}),
    };
  },
  head: () => pageHead("الكروت", "توليد كروت الدخول على دفعات لكل شبكة، مع تصديرها ومتابعة المستخدم منها."),
  component: CardsPage,
});
