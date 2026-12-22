import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage } from "@/components/dashboard/pages";
export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "التقارير والإحصائيات | راديوس كلاود" },
      {
        name: "description",
        content:
          "التقارير والإحصائيات في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:title", content: "التقارير والإحصائيات | راديوس كلاود" },
      {
        property: "og:description",
        content:
          "التقارير والإحصائيات في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReportsPage,
});
