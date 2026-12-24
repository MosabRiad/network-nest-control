import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionConfirmation, confirmAction } from "@/components/dashboard/confirm-action";

afterEach(cleanup);
describe("confirmation safety", () => {
  it("does not execute when cancelled", async () => {
    const run = vi.fn();
    render(<ActionConfirmation />);
    act(() => confirmAction("إيقاف الحساب", "منع الدخول", run));
    fireEvent.click(await screen.findByRole("button", { name: /^إلغاء$/ }));
    expect(run).not.toHaveBeenCalled();
  });
  it("executes once and prevents closing while the action is pending", async () => {
    let finish: (() => void) | undefined;
    const run = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<ActionConfirmation />);
    act(() => confirmAction("إيقاف الحساب", "منع الدخول", run));
    fireEvent.click(await screen.findByRole("button", { name: /^تأكيد$/ }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /^إغلاق$/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^إلغاء$/ })).toBeDisabled();
    await act(async () => finish?.());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});