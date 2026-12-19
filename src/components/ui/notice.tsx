import { CircleCheck, TriangleAlert } from "lucide-react";

export type NoticeTone = "success" | "error" | "warning";

const TONES: Record<NoticeTone, { text: string; soft: string }> = {
  success: { text: "text-positive", soft: "bg-positive-soft" },
  error: { text: "text-negative", soft: "bg-negative-soft" },
  warning: { text: "text-warning", soft: "bg-warning-soft" },
};

/**
 * Tells the user how something went. Errors are announced at once, the rest politely.
 * `plain` drops the background, for a line under a form.
 */
export function Notice({ tone, plain = false, className = "", children }: { tone: NoticeTone; plain?: boolean; className?: string; children: React.ReactNode }) {
  const { text, soft } = TONES[tone];
  const Icon = tone === "success" ? CircleCheck : TriangleAlert;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2 text-sm ${text} ${plain ? "" : `rounded-lg p-3 ${soft}`} ${className}`}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
