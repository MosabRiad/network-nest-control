import { createFileRoute } from "@tanstack/react-router";
import { CardCheckPage } from "@/components/dashboard/card-check";
import { pageHead } from "@/components/dashboard/head";

export const Route = createFileRoute("/card-check")({
  head: () =>
    pageHead("فحص البطاقة", "اكتب رقم البطاقة لعرض حالتها ووقتها وصلاحيتها واستهلاكها وجهازها."),
  component: CardCheckPage,
});
