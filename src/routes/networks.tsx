import { createFileRoute } from "@tanstack/react-router";
import { NetworksPage } from "@/components/dashboard/pages";
export const Route = createFileRoute("/networks")({
  head: () => ({
    meta: [
      { title: "الشبكات | راديوس كلاود" },
      {
        name: "description",
        content: "الشبكات في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:title", content: "الشبكات | راديوس كلاود" },
      {
        property: "og:description",
        content: "الشبكات في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: NetworksPage,
});
