import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { type ControlSize, controlClass, WithIcon } from "./control";
import { DateInput } from "./date-input";

/** A label above one control. */
export function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`flex flex-col gap-1 text-sm ${className}`}>
      <span className="text-secondary">{label}</span>
      {children}
    </label>
  );
}

/** Text inputs, and date and month inputs with a calendar icon. `className` sets the width or font. */
export function Input({ controlSize = "md", className = "", ...props }: ComponentProps<"input"> & { controlSize?: ControlSize }) {
  if (props.type === "date" || props.type === "month") return <DateInput controlSize={controlSize} className={className} {...props} />;
  return <input className={`${controlClass(controlSize)} ${className}`} {...props} />;
}

/** The browser's own select and list, with our arrow. `className` sets the width. */
export function Select({ controlSize = "md", className, ...props }: ComponentProps<"select"> & { controlSize?: ControlSize }) {
  return (
    <WithIcon icon={ChevronDown} size={controlSize} className={className}>
      <select className={`w-full min-w-0 cursor-pointer appearance-none truncate ${controlClass(controlSize, true)}`} {...props} />
    </WithIcon>
  );
}

export function FileInput({ className = "", ...props }: Omit<ComponentProps<"input">, "type">) {
  return (
    <input
      type="file"
      className={`max-w-full text-sm text-secondary file:mr-3 file:h-9 file:rounded-lg file:border-0 file:bg-raised file:px-3 file:text-sm file:font-medium file:text-ink ${className}`}
      {...props}
    />
  );
}
