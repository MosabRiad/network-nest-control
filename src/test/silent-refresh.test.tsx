import { QueryClient, QueryClientProvider, focusManager, useQuery } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({ readings: vi.fn(), boot: vi.fn() }));
vi.mock("@/lib/platform.functions", () => ({ getNetworkReadings: rpc.readings, getBoot: rpc.boot }));
import { networkReadingsQuery } from "@/lib/boot";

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
  it("refreshes every 3 seconds without resetting the entered value or blanking current data", async () => {
    open();
    await advance(1);
    expect(screen.getByRole("status")).toHaveTextContent("10");
    fireEvent.change(screen.getByLabelText("اسم"), { target: { value: "user123" } });
    await advance(2998);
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
    await advance(9000);
    expect(rpc.readings).toHaveBeenCalledTimes(1);
    cleanup(); client.clear(); rpc.readings.mockClear();
    open(false);
    await advance(9000);
    expect(rpc.readings).not.toHaveBeenCalled();
  });
  it("keeps old readings visible during a slow request and does not overlap requests", async () => {
    open(); await advance(1);
    let finish: ((value: unknown) => void) | undefined;
    rpc.readings.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    await advance(9000);
    expect(rpc.readings).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("10");
    await act(async () => { finish?.({ subscribers: [{ usedSeconds: 30 }], packages: [], batches: [] }); });
    await advance(1);
    expect(screen.getByRole("status")).toHaveTextContent("30");
  });
});