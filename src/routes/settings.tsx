import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { SettingsPage } from "@/components/dashboard/settings";

export const Route = createFileRoute("/settings")({
  head: () =>
    pageHead(
      "إعدادات النظام",
      "إعدادات المنصة: الهوية، ربط MikroTik والريديس، الأمان والنسخ الاحتياطي.",
    ),
  component: SettingsPage,
});
