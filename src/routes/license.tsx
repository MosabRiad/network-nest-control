import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { LicensePage } from "@/components/dashboard/settings";

export const Route = createFileRoute("/license")({
  head: () => pageHead("الترخيص", "رقم رخصة الشبكة وحالتها وحد المشتركين وتاريخا البدء والانتهاء."),
  component: LicensePage,
});
