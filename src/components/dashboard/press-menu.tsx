import { useRef, useState, type ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * A menu that opens only after a complete press. Radix's own trigger opens on the first touch, so
 * on a phone a finger merely brushing the button flew the menu open. A touch is stopped before it
 * reaches the trigger, and a completed click toggles the menu on every device.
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
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <DropdownMenu dir="rtl" modal={false} open={open} onOpenChange={setOpen}>
      <span
        className="press-menu"
        onPointerDownCapture={(event) => {
          if (event.pointerType !== "mouse") event.stopPropagation();
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            ref={trigger}
            type="button"
            className={className}
            aria-label={ariaLabel}
            disabled={disabled}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => setOpen((previous) => !previous)}
          >
            {label}
          </button>
        </DropdownMenuTrigger>
      </span>
      <DropdownMenuContent
        align={align}
        className="action-menu"
        onInteractOutside={(event) => {
          if (event.target instanceof Node && trigger.current?.contains(event.target)) {
            event.preventDefault();
          }
        }}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
