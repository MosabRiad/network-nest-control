import { queryOptions } from "@tanstack/react-query";
import { getBoot } from "./platform.functions";

/** Loaded once and kept until sign-in, sign-out or a failed save asks for fresh records. */
export const bootQuery = queryOptions({
  queryKey: ["boot"],
  queryFn: () => getBoot(),
  staleTime: Infinity,
});
