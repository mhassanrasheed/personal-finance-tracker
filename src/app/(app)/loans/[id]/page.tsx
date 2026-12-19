import type { Metadata } from "next";
import { LoanPersonPage } from "@/features/loans";

export const metadata: Metadata = { title: "Loan" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <LoanPersonPage id={(await params).id} />;
}
