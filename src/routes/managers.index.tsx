import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { ManagersPage } from "@/components/dashboard/managers";

export const Route = createFileRoute("/managers/")({
  head: () => pageHead("المدراء", "حسابات أصحاب الشبكات، تواريخ الانتهاء وحدود المشتركين لكل خطة."),
  component: ManagersPage,
});
