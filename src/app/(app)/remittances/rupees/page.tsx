import type { Metadata } from "next";
import { FillRupeesPage } from "@/features/remittances";

export const metadata: Metadata = { title: "Enter rupees received" };

export default function Page() {
  return <FillRupeesPage />;
}
