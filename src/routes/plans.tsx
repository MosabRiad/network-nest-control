import { createFileRoute } from "@tanstack/react-router";
import { PlansPage } from "@/components/dashboard/pages";
export const Route = createFileRoute("/plans")({
  head: () => ({
    meta: [
      { title: "الباقات والاشتراكات | راديوس كلاود" },
      {
        name: "description",
        content:
          "الباقات والاشتراكات في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:title", content: "الباقات والاشتراكات | راديوس كلاود" },
      {
        property: "og:description",
        content:
          "الباقات والاشتراكات في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PlansPage,
});
