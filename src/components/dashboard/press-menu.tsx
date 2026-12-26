import { useState, type ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * A menu that opens only after a complete press. Radix's own trigger opens on the first touch, so
 * on a phone a finger merely brushing the button flew the menu open. A touch is stopped before it
 * reaches the trigger, and the menu opens from the click that ends the press instead; a mouse
 * still opens it on the spot.
 */
export function PressMenu({
  label,
  className,
  align = "start",
  ariaLabel,
  disabled,
  children,
}: {
  label: ReactNode;
  className: string;
  align?: "start" | "center" | "end";
  ariaLabel?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu dir="rtl" open={open} onOpenChange={setOpen}>
      <span
        className="press-menu"
        onPointerDownCapture={(event) => {
          if (event.pointerType !== "mouse") event.stopPropagation();
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={className}
            aria-label={ariaLabel}
            disabled={disabled}
            onClick={() => setOpen(true)}
          >
            {label}
          </button>
        </DropdownMenuTrigger>
      </span>
      <DropdownMenuContent align={align} className="action-menu">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
