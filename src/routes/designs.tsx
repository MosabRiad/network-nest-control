import { createFileRoute } from "@tanstack/react-router";
import { DesignsPage } from "@/components/dashboard/designs";
import { pageHead } from "@/components/dashboard/head";

export const Route = createFileRoute("/designs")({
  // "new" opens an empty design, a number opens that design for editing.
  validateSearch: (search: Record<string, unknown>): { edit?: string } => {
    const edit = search["edit"];
    const value = typeof edit === "number" ? String(edit) : edit;
    return typeof value === "string" && /^(new|\d{1,12})$/.test(value) ? { edit: value } : {};
  },
  head: () =>
    pageHead("التصميمات", "تصميم شكل الكروت المطبوعة: المقاس والخلفية ومواضع اسم المستخدم وكلمة المرور."),
  component: DesignsPage,
});
