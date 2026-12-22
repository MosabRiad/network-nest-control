import { createFileRoute } from "@tanstack/react-router";
import { InvoicesPage } from "@/components/dashboard/pages";
export const Route = createFileRoute("/invoices")({
  head: () => ({
    meta: [
      { title: "الفواتير والمدفوعات | راديوس كلاود" },
      {
        name: "description",
        content:
          "الفواتير والمدفوعات في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:title", content: "الفواتير والمدفوعات | راديوس كلاود" },
      {
        property: "og:description",
        content:
          "الفواتير والمدفوعات في راديوس كلاود — منصة لإدارة الشبكات والاشتراكات ومتابعة أصحاب الشبكات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: InvoicesPage,
});
