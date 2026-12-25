import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { Overview } from "@/components/dashboard/overview";

export const Route = createFileRoute("/dashboard")({
  head: () =>
    pageHead(
      "لوحة الإدارة",
      "لوحة إدارة RADIUS وسيرفرات MikroTik: المدراء، السيرفرات والمشتركون في لمحة واحدة.",
    ),
  component: Overview,
});
