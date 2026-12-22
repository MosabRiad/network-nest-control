import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { PackagesPage } from "@/components/dashboard/packages";

export const Route = createFileRoute("/packages")({
  head: () => pageHead("باقات المشتركين", "باقات السرعة والمدة والسعر التي تبيعها كل شبكة لمشتركيها."),
  component: PackagesPage,
});
