import { createFileRoute } from "@tanstack/react-router";
import { CleanerPage } from "@/components/dashboard/cleaner";
import { pageHead } from "@/components/dashboard/head";

export const Route = createFileRoute("/cleaner")({
  head: () =>
    pageHead("منظف الجداول", "تنظيف الجلسات القديمة وسجلات النظام وبقايا الأسماء المحذوفة."),
  component: CleanerPage,
});
