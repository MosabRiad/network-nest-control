import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PressMenu } from "@/components/dashboard/press-menu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

afterEach(cleanup);
describe("complete-press menus", () => {
  it("opens on one click and closes on the second click on the same button", () => {
    render(<PressMenu label="إجراءات" className="action-trigger"><DropdownMenuItem>تعديل</DropdownMenuItem></PressMenu>);
    const button = screen.getByRole("button", { name: "إجراءات" });
    fireEvent.click(button);
    expect(screen.getByRole("menuitem", { name: "تعديل" })).toBeVisible();
    fireEvent.click(button);
    expect(screen.queryByRole("menuitem", { name: "تعديل" })).toBeNull();
  });
  it("does not open on finger contact without a completed click", () => {
    render(<PressMenu label="إجراءات" className="action-trigger"><DropdownMenuItem>تعديل</DropdownMenuItem></PressMenu>);
    fireEvent.pointerDown(screen.getByRole("button", { name: "إجراءات" }), { pointerType: "touch" });
    expect(screen.queryByRole("menuitem", { name: "تعديل" })).toBeNull();
  });
});