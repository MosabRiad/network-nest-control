import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { SettingsPage } from "@/components/dashboard/settings";

export const Route = createFileRoute("/settings")({
  head: () =>
    pageHead(
      "إعدادات النظام",
      "إعدادات الشبكة وفصل عدم الاستخدام، وإعدادات المنصة وربط MikroTik والريديس.",
    ),
  component: SettingsPage,
});
