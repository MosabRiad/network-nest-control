import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { SubscribersPage } from "@/components/dashboard/pages";

export const Route = createFileRoute("/subscribers")({
  head: () => pageHead("المشتركون", "مشتركو كل شبكة وسيرفرها مع حالة الاتصال والاستهلاك."),
  component: SubscribersPage,
});
