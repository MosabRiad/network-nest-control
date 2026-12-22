import { createFileRoute } from "@tanstack/react-router";
import { CustomerPage } from "@/components/dashboard/pages";
export const Route = createFileRoute("/customers")({
  head: () => ({
    meta: [
      { title: "لوحة صاحب الشبكة | راديوس كلاود" },
      {
        name: "description",
        content:
          "لوحة صاحب الشبكة في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:title", content: "لوحة صاحب الشبكة | راديوس كلاود" },
      {
        property: "og:description",
        content:
          "لوحة صاحب الشبكة في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CustomerPage,
});
