import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { BackupPage } from "@/components/dashboard/backup";
export const Route = createFileRoute("/backup")({
  head: () =>
    pageHead(
      "النسخ الاحتياطي والاستيراد",
      "تنزيل نسخة من كرتي اونلاين واستعادتها واستيراد حسابات RADIUS.",
    ),
  component: BackupPage,
});
