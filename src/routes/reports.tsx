import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { ReportsPage } from "@/components/dashboard/pages";

export const Route = createFileRoute("/reports")({
  head: () => pageHead("التقارير", "استخدام حدود الخطط والمتصلون على كل سيرفر."),
  component: ReportsPage,
});
