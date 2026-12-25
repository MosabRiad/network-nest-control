import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { ActivityPage, activityQuery } from "@/components/dashboard/log";

export const Route = createFileRoute("/activity")({
  loader: ({ context }) => context.queryClient.ensureQueryData(activityQuery),
  head: () => pageHead("سجل النشاط", "سجل نشاط شبكتك: المشتركون والكروت والباقات والإعدادات."),
  component: ActivityPage,
  errorComponent: () => <p role="alert">تعذّرت قراءة سجل النشاط. أعد فتح الصفحة.</p>,
  notFoundComponent: () => <p>السجل غير موجود.</p>,
});
