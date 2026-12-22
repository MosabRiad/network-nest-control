import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { CustomerPage } from "@/components/dashboard/pages";

export const Route = createFileRoute("/customers")({
  head: () => pageHead("لوحة صاحب الشبكة", "معاينة لوحة صاحب الشبكة: سيرفراته ومشتركوه فقط."),
  component: CustomerPage,
});
