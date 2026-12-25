import { QueryClient, QueryClientProvider, focusManager, useQuery } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({ readings: vi.fn(), boot: vi.fn(), live: vi.fn() }));
vi.mock("@/lib/platform.functions", () => ({ getNetworkReadings: rpc.readings, getBoot: rpc.boot, getLiveSessions: rpc.live }));
import { liveSessionsQuery, networkReadingsQuery } from "@/lib/boot";
import { applyLive, due, CARD_CLEANUP_MS, UPKEEP_MS } from "@/components/dashboard/rules";

function Panel({ enabled = true }: { enabled?: boolean }) {
  const { data } = useQuery({ ...networkReadingsQuery, enabled });
  const [name, setName] = useState("");
  return <><input aria-label="اسم" value={name} onChange={(e) => setName(e.target.value)} />
    <output>{data?.subscribers[0]?.usedSeconds ?? 0}</output></>;
}

let client: QueryClient;
beforeEach(() => {
  vi.useFakeTimers();
  focusManager.setFocused(true);
  rpc.readings.mockReset();
  rpc.readings.mockResolvedValue({ subscribers: [{ usedSeconds: 10 }], packages: [], batches: [] });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => { cleanup(); client.clear(); focusManager.setFocused(undefined); vi.useRealTimers(); });
async function advance(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
function open(enabled = true) { render(<QueryClientProvider client={client}><Panel enabled={enabled} /></QueryClientProvider>); }

describe("silent account refresh", () => {
  it("refreshes the list every 30 seconds without resetting the entered value or blanking current data", async () => {
    open();
    await advance(1);
    expect(screen.getByRole("status")).toHaveTextContent("10");
    fireEvent.change(screen.getByLabelText("اسم"), { target: { value: "user123" } });
    await advance(29_998);
    expect(rpc.readings).toHaveBeenCalledTimes(1);
    rpc.readings.mockResolvedValue({ subscribers: [{ usedSeconds: 20 }], packages: [], batches: [] });
    await advance(10);
    expect(rpc.readings).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("20");
    expect(screen.getByLabelText("اسم")).toHaveValue("user123");
  });
  it("does not poll while the page is hidden or the session is disabled", async () => {
    open();
    await advance(1);
    focusManager.setFocused(false);
    await advance(90_000);
    expect(rpc.readings).toHaveBeenCalledTimes(1);
    cleanup(); client.clear(); rpc.readings.mockClear();
    open(false);
    await advance(90_000);
    expect(rpc.readings).not.toHaveBeenCalled();
  });
  it("keeps old readings visible during a slow request and does not overlap requests", async () => {
    open(); await advance(1);
    let finish: ((value: unknown) => void) | undefined;
    rpc.readings.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    await advance(90_000);
    expect(rpc.readings).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("10");
    await act(async () => { finish?.({ subscribers: [{ usedSeconds: 30 }], packages: [], batches: [] }); });
    await advance(1);
    expect(screen.getByRole("status")).toHaveTextContent("30");
  });
  it("asks who is connected every 5 seconds", async () => {
    rpc.live.mockReset(); rpc.live.mockResolvedValue([]);
    function Live() { useQuery(liveSessionsQuery); return null; }
    render(<QueryClientProvider client={client}><Live /></QueryClientProvider>);
    await advance(1);
    await advance(4_998);
    expect(rpc.live).toHaveBeenCalledTimes(1);
    await advance(10);
    expect(rpc.live).toHaveBeenCalledTimes(2);
  });
});

describe("connected now between two full lists", () => {
  const session = { id: "9", serverId: 2, ip: "10.0.0.5", mac: "", startedAt: null };
  const list = [
    { id: 1, onlineServerId: null, ip: null, liveSessions: [] },
    { id: 2, onlineServerId: 2, ip: "10.0.0.7", liveSessions: [{ ...session, id: "4", ip: "10.0.0.7" }] },
  ];
  it("marks a new connection and clears one that ended", () => {
    const next = applyLive(list, [{ id: 1, sessions: [session] }]);
    expect(next[0]).toMatchObject({ onlineServerId: 2, ip: "10.0.0.5", liveSessions: [session] });
    expect(next[1]).toMatchObject({ onlineServerId: null, ip: null, liveSessions: [] });
  });
  it("keeps the same objects when nothing changed, so no row is drawn again", () => {
    const same = applyLive(list, [{ id: 2, sessions: list[1]?.liveSessions ?? [] }]);
    expect(same).toBe(list);
  });
});

describe("upkeep off the fast refresh", () => {
  it("runs repairs every 5 minutes and card cleanup once a day", () => {
    expect(due(0, UPKEEP_MS, 1_000)).toBe(true);
    expect(due(1_000, UPKEEP_MS, 1_000 + 5 * 60_000 - 1)).toBe(false);
    expect(due(1_000, UPKEEP_MS, 1_000 + 5 * 60_000)).toBe(true);
    expect(due(1_000, CARD_CLEANUP_MS, 1_000 + 24 * 3600_000 - 1)).toBe(false);
    expect(due(1_000, CARD_CLEANUP_MS, 1_000 + 24 * 3600_000)).toBe(true);
  });
});
