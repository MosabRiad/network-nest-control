import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { LoginPage } from "@/components/dashboard/login";

export const Route = createFileRoute("/login")({
  head: () =>
    pageHead("تسجيل الدخول", "الدخول إلى لوحة كرتي اونلاين لإدارة RADIUS وسيرفرات MikroTik."),
  component: LoginPage,
});
