import { createFileRoute } from "@tanstack/react-router";
import { ForwardsPage } from "@/components/dashboard/forwards";
import { pageHead } from "@/components/dashboard/head";

export const Route = createFileRoute("/forwards")({
  head: () =>
    pageHead("توجيه البورتات", "فتح Winbox أو خدمة على راوتر من خارج الشبكة عبر بورت على الخادم."),
  component: ForwardsPage,
});
