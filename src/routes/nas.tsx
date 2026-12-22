import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { NasPage } from "@/components/dashboard/nas";

export const Route = createFileRoute("/nas")({
  head: () => pageHead("سيرفرات NAS", "راوترات الشبكة التي يدخل منها المشتركون، بعنوان كل راوتر وحالته."),
  component: NasPage,
});
