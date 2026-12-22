import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { CustomerPage } from "@/components/dashboard/pages";
import { RouteError, RouteNotFound } from "@/components/dashboard/route-states";
import { getNetworkLabel } from "@/lib/host.functions";

export const Route = createFileRoute("/customers")({
  loader: () => getNetworkLabel(),
  head: () => pageHead("لوحة صاحب الشبكة", "لوحة صاحب الشبكة: سيرفراته ومشتركوه فقط."),
  component: CustomersRoute,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function CustomersRoute() {
  const { label } = Route.useLoaderData();
  return <CustomerPage networkLabel={label} />;
}
