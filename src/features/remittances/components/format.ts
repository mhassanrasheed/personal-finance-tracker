import { isRemittancePurpose, PURPOSE_LABELS } from "@/domain/remittances";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

export const formatDate = (d: string) => dateFormat.format(new Date(`${d}T00:00:00Z`));

/** Names a line of totals: a purpose, "2030" or "Dec 2030". */
export const totalLabel = (key: string) =>
  isRemittancePurpose(key) ? PURPOSE_LABELS[key] : key.length === 4 ? key : monthFormat.format(new Date(`${key}-01T00:00:00Z`));

export const formatRupees = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-GB")}`;

/** "1 transfer", "3 transfers" */
export const transfers = (n: number) => `${n.toLocaleString("en-GB")} transfer${n === 1 ? "" : "s"}`;
