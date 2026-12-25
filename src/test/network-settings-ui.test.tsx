import { ActionConfirmation } from "@/components/dashboard/confirm-action";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ save: vi.fn(async (_settings: unknown) => ({ ok: true } as { ok: true } | { ok: false; error: string })) }));
vi.mock("@/components/dashboard/store", () => ({ useDemo: () => ({
  session: { user: { role: "manager" }, label: "net" },
  managers: [{ id: 7, network: "الشبكة", idleMinutes: 0 }],
  saveNetworkSettings: state.save,
}) }));
vi.mock("@/components/dashboard/shell", () => ({
  DashboardShell: ({ children }: { children: import("react").ReactNode }) => <div>{children}<ActionConfirmation /></div>,
  PageHeading: () => null,
}));
// The policies section is /settings without a tab.
vi.mock("@tanstack/react-router", () => ({ useRouterState: () => false }));
import { SettingsPage } from "@/components/dashboard/settings";
beforeEach(() => { state.save.mockClear(); state.save.mockResolvedValue({ ok: true }); });
describe("owner settings form", () => {
  it("cancels without changing network settings", async () => {
    render(<SettingsPage />);
    fireEvent.click(screen.getByRole("button", { name: "حفظ الإعدادات" }));
    fireEvent.click(await screen.findByRole("button", { name: "إلغاء" }));
    expect(state.save).not.toHaveBeenCalled();
  });
  it("sends the entered network idle minutes and confirms only a successful save", async () => {
    render(<SettingsPage />);
    fireEvent.change(screen.getByLabelText(/فصل عند عدم الاستخدام/), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ الإعدادات" }));
    expect(state.save).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "تأكيد" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith({ idleMinutes: 3, endHour: null, cardDeleteDays: 30, cardQuotaDeleteDays: 30, purgeHistory: true }));
    await screen.findByRole("status");
  });
  it("shows a refused save as an error, not a successful save", async () => {
    state.save.mockResolvedValue({ ok: false, error: "تعذّرت المزامنة" });
    render(<SettingsPage />);
    fireEvent.click(screen.getByRole("button", { name: "حفظ الإعدادات" }));
    fireEvent.click(await screen.findByRole("button", { name: "تأكيد" }));
    await screen.findByRole("alert");
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("never offers 0 days for card cleanup and sends the history choice", async () => {
    render(<SettingsPage />);
    expect(screen.getByLabelText(/حذف الكرت بعد انتهاء صلاحيته/)).toHaveAttribute("min", "1");
    expect(screen.getByLabelText(/حذف الكرت بعد انتهاء وقته/)).toHaveAttribute("min", "1");
    fireEvent.click(screen.getByRole("switch", { name: /حذف سجل الجلسات والتفعيل/ }));
    fireEvent.click(screen.getByRole("button", { name: "حفظ الإعدادات" }));
    fireEvent.click(await screen.findByRole("button", { name: "تأكيد" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ purgeHistory: false, cardDeleteDays: 30 })));
  });
});
