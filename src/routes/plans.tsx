import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { PlansPage } from "@/components/dashboard/plans";

export const Route = createFileRoute("/plans")({
  head: () => pageHead("الخطط وحدود المشتركين", "حدود المشتركين النشطين وعدد السيرفرات لكل خطة."),
  component: PlansPage,
});
