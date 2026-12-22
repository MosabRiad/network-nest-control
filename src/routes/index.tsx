import { createFileRoute } from "@tanstack/react-router";
import { Overview } from "@/components/dashboard/overview";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "نظرة عامة | راديوس كلاود" },
      {
        name: "description",
        content:
          "نظرة عامة في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:title", content: "نظرة عامة | راديوس كلاود" },
      {
        property: "og:description",
        content:
          "نظرة عامة في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Overview,
});
