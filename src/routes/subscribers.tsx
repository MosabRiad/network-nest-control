import { createFileRoute } from "@tanstack/react-router";
import { SubscribersPage } from "@/components/dashboard/pages";
export const Route = createFileRoute("/subscribers")({
  head: () => ({
    meta: [
      { title: "المشتركون | راديوس كلاود" },
      {
        name: "description",
        content:
          "المشتركون في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:title", content: "المشتركون | راديوس كلاود" },
      {
        property: "og:description",
        content:
          "المشتركون في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SubscribersPage,
});
