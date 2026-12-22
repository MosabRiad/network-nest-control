import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { ManagerDetailPage } from "@/components/dashboard/managers";

export const Route = createFileRoute("/managers/$managerId")({
  head: () => pageHead("تفاصيل المدير", "سيرفرات المدير وبيانات كل سيرفر وحالة ريديس شبكته."),
  component: ManagerDetail,
});

function ManagerDetail() {
  const { managerId } = Route.useParams();
  return <ManagerDetailPage managerId={Number(managerId)} />;
}
