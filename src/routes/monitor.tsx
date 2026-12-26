import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { MonitorPage } from "@/components/dashboard/monitor";

export const Route = createFileRoute("/monitor")({
  head: () =>
    pageHead(
      "المراقبة والخدمات",
      "استهلاك المعالج والذاكرة، حالة خدمات FreeRADIUS وRADIUS كل شبكة.",
    ),
  component: MonitorPage,
});
