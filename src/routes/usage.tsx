import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { UsagePage } from "@/components/dashboard/login";

export const Route = createFileRoute("/usage")({
  head: () =>
    pageHead("متابعة استهلاك المشتركين", "تحقق من استهلاك اشتراكك وحالته وتاريخ انتهائه."),
  component: UsagePage,
});
