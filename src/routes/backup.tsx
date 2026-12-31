import { z } from "zod";
import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { BackupPage } from "@/components/dashboard/backup";
export const Route = createFileRoute("/backup")({
  validateSearch: z.object({ backupView: z.string().optional() }),
  head: () =>
    pageHead(
      "النسخ الاحتياطي والاستعادة",
      "تنزيل نسخة من كرتي اونلاين واستعادتها واستيراد حسابات RADIUS.",
    ),
  component: BackupPage,
});
