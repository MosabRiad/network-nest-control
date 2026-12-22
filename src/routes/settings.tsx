import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/dashboard/pages";
export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "الإعدادات | راديوس كلاود" },
      {
        name: "description",
        content:
          "الإعدادات في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:title", content: "الإعدادات | راديوس كلاود" },
      {
        property: "og:description",
        content:
          "الإعدادات في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});
