import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/dashboard/head";
import { LoginPage } from "@/components/dashboard/login";
import { RouteError, RouteNotFound } from "@/components/dashboard/route-states";
import { getNetworkLabel } from "@/lib/host.functions";

export const Route = createFileRoute("/login")({
  loader: () => getNetworkLabel(),
  head: () =>
    pageHead("تسجيل الدخول", "الدخول إلى لوحة كرتي اونلاين لإدارة RADIUS وسيرفرات MikroTik."),
  component: LoginRoute,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function LoginRoute() {
  const { label } = Route.useLoaderData();
  return <LoginPage networkLabel={label} />;
}
