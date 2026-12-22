import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { PrintPage } from "@/components/dashboard/print";

export const Route = createFileRoute("/print")({
  // The batch, the chosen design (0 = the basic one) and which cards print live in the address.
  validateSearch: (
    search: Record<string, unknown>,
  ): { batch?: number; design?: number; show?: string } => {
    const batch = Number(search["batch"]);
    const design = search["design"] === undefined ? Number.NaN : Number(search["design"]);
    const show = search["show"];
    return {
      ...(Number.isInteger(batch) && batch > 0 ? { batch } : {}),
      ...(Number.isInteger(design) && design >= 0 ? { design } : {}),
      ...(typeof show === "string" ? { show } : {}),
    };
  },
  head: () => pageHead("طباعة الكروت", "طباعة دفعة كروت على ورق A4 بالتصميم الذي تختاره."),
  component: PrintPage,
});
