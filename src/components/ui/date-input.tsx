"use client";

import { Calendar } from "lucide-react";
import type { ComponentProps } from "react";
import { type ControlSize, controlClass, WithIcon } from "./control";

/**
 * A date or month input with our own calendar icon. Clicking anywhere in it opens the browser's picker;
 * the parts can still be typed.
 */
export function DateInput({ controlSize = "md", className, onClick, ...props }: ComponentProps<"input"> & { controlSize?: ControlSize }) {
  return (
    <WithIcon icon={Calendar} size={controlSize} className={className}>
      <input
        className={`w-full min-w-0 [&::-webkit-calendar-picker-indicator]:hidden ${controlClass(controlSize, true)}`}
        onClick={(e) => {
          onClick?.(e);
          try {
            e.currentTarget.showPicker?.();
          } catch {
            // The browser won't open a picker here (e.g. a read-only field): typing still works.
          }
        }}
        {...props}
      />
    </WithIcon>
  );
}
