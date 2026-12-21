import type { Metadata } from "next";
import { SharedBillsPage } from "@/features/shared-bills";

export const metadata: Metadata = { title: "Shared bills" };

export default function Page() {
  return <SharedBillsPage />;
}
