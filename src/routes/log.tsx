import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { pageHead } from "@/components/dashboard/head";
import { LogPage, logQuery } from "@/components/dashboard/log";
export const Route = createFileRoute("/log")({
  validateSearch: z.object({ q: z.string().optional() }),
  loader: ({ context }) => {
    return context.queryClient.ensureQueryData(logQuery);
  },
  head: () =>
    pageHead("سجل العمليات", "تتبع عمليات الإدارة والمشتركين والسيرفرات في كرتي اونلاين."),
  component: LogPage,
  errorComponent: () => <p role="alert">تعذّرت قراءة السجل. أعد فتح الصفحة.</p>,
  notFoundComponent: () => <p>السجل غير موجود.</p>,
});
