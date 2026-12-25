import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { pageHead } from "@/components/dashboard/head";
import { SettingsPage } from "@/components/dashboard/settings";

export const Route = createFileRoute("/settings")({
  validateSearch: z.object({ tab: z.string().optional() }),
  head: () =>
    pageHead(
      "إعدادات النظام",
      "إعدادات الشبكة وفصل عدم الاستخدام، وإعدادات المنصة وربط MikroTik والريديس.",
    ),
  component: SettingsPage,
});
