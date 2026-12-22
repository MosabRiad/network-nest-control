import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { ServersPage } from "@/components/dashboard/servers";

export const Route = createFileRoute("/servers")({
  head: () =>
    pageHead("السيرفرات", "راوترات MikroTik المرتبطة بالمنصة مع سكريبت التفعيل الجاهز للنسخ."),
  component: ServersPage,
});
