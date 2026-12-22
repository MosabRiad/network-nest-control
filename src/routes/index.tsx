import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/components/dashboard/landing";

const TITLE = "كرتي اونلاين | منصة RADIUS لإدارة شبكات MikroTik";
const DESCRIPTION =
  "منصة عربية تربط راوترات MikroTik بخادم RADIUS واحد: حسابات المشتركين، السرعات، الاستهلاك وتاريخ الانتهاء لكل شبكة من لوحة واحدة.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LandingPage,
});
