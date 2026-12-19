import type { ComponentProps } from "react";

type ControlSize = "md" | "sm";

const SIZES: Record<ControlSize, string> = {
  md: "h-10 px-3 text-sm md:h-9",
  sm: "h-8 px-2 text-xs",
};

const control = (size: ControlSize, className: string) =>
  `max-w-full rounded-lg border border-line-strong bg-surface text-ink ${SIZES[size]} ${className}`;

/** A label above one control. */
export function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`flex flex-col gap-1 text-sm ${className}`}>
      <span className="text-secondary">{label}</span>
      {children}
    </label>
  );
}

/** Text, date and month inputs. */
export function Input({ controlSize = "md", className = "", ...props }: ComponentProps<"input"> & { controlSize?: ControlSize }) {
  return <input className={control(controlSize, className)} {...props} />;
}

export function Select({ controlSize = "md", className = "", ...props }: ComponentProps<"select"> & { controlSize?: ControlSize }) {
  return <select className={control(controlSize, className)} {...props} />;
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
