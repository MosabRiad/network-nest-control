import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { SubscriberFormPage } from "@/components/dashboard/subscriber-form";

const whole = (value: unknown) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : undefined;
};

export const Route = createFileRoute("/subscriber")({
  // `id` opens that subscriber for editing; without it the page adds a new one, for the
  // network the administration was looking at (`network`).
  validateSearch: (search: Record<string, unknown>): { id?: number; network?: number } => {
    const id = whole(search["id"]);
    const network = whole(search["network"]);
    return { ...(id ? { id } : {}), ...(network ? { network } : {}) };
  },
  head: () => pageHead("بيانات المشترك", "إضافة مشترك Hotspot أو PPPoE أو تعديل بياناته وباقته."),
  component: SubscriberFormPage,
});
