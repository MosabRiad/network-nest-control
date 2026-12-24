import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ save: vi.fn(async (_settings: unknown) => ({ ok: true } as { ok: true } | { ok: false; error: string })) }));
vi.mock("@/components/dashboard/store", () => ({ useDemo: () => ({
  session: { user: { role: "manager" }, label: "net" },
  managers: [{ id: 7, network: "الشبكة", idleMinutes: 0 }],
  saveNetworkSettings: state.save,
}) }));
vi.mock("@/components/dashboard/shell", () => ({
  DashboardShell: ({ children }: { children: import("react").ReactNode }) => <div>{children}</div>,
  PageHeading: () => null,
}));
import { SettingsPage } from "@/components/dashboard/settings";
beforeEach(() => { state.save.mockClear(); state.save.mockResolvedValue({ ok: true }); });
describe("owner settings form", () => {
  it("sends the entered network idle minutes and confirms only a successful save", async () => {
    render(<SettingsPage />);
    fireEvent.change(screen.getByLabelText(/فصل عند عدم الاستخدام/), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ الإعدادات" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith({ idleMinutes: 3, endHour: null, cardDeleteDays: 0, cardQuotaDeleteDays: 0 }));
    await screen.findByRole("status");
  });
  it("shows a refused save as an error, not a successful save", async () => {
    state.save.mockResolvedValue({ ok: false, error: "تعذّرت المزامنة" });
    render(<SettingsPage />);
    fireEvent.click(screen.getByRole("button", { name: "حفظ الإعدادات" }));
    await screen.findByRole("alert");
    expect(screen.queryByRole("status")).toBeNull();
  });
});
