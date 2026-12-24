import { queryOptions } from "@tanstack/react-query";
import { getBoot, getNetworkReadings } from "./platform.functions";

/** Loaded once and kept until sign-in, sign-out or a failed save asks for fresh records. */
export const bootQuery = queryOptions({
  queryKey: ["boot"],
  queryFn: () => getBoot(),
  staleTime: Infinity,
});

export const networkReadingsQuery = queryOptions({
  queryKey: ["network-readings"],
  queryFn: () => getNetworkReadings(),
  staleTime: 3_000,
  refetchInterval: 3_000,
  refetchIntervalInBackground: false,
  notifyOnChangeProps: ["data"],
});
