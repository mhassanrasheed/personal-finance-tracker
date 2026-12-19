import type { Metadata } from "next";
import { LoansPage } from "@/features/loans";

export const metadata: Metadata = { title: "Loans" };

export default function Page() {
  return <LoansPage />;
}
