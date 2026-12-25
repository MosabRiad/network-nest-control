import { queryOptions } from "@tanstack/react-query";
import { LIST_REFRESH_MS, LIVE_REFRESH_MS } from "@/components/dashboard/rules";
import { getBoot, getLiveSessions, getNetworkReadings } from "./platform.functions";

/** Loaded once and kept until sign-in, sign-out or a failed save asks for fresh records. */
export const bootQuery = queryOptions({
  queryKey: ["boot"],
  queryFn: () => getBoot(),
  staleTime: Infinity,
});

/** The whole account list with its usage: every 30 seconds, and at once after a change. */
export const networkReadingsQuery = queryOptions({
  queryKey: ["network-readings"],
  queryFn: () => getNetworkReadings(),
  staleTime: LIST_REFRESH_MS,
  refetchInterval: LIST_REFRESH_MS,
  refetchIntervalInBackground: false,
  notifyOnChangeProps: ["data"],
});

/** Who is connected now: a light reading every 5 seconds, laid over the list. */
export const liveSessionsQuery = queryOptions({
  queryKey: ["live-sessions"],
  queryFn: () => getLiveSessions(),
  staleTime: LIVE_REFRESH_MS,
  refetchInterval: LIVE_REFRESH_MS,
  refetchIntervalInBackground: false,
  notifyOnChangeProps: ["data"],
});
