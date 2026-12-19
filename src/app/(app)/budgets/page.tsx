import type { Metadata } from "next";
import { BudgetsPage } from "@/features/budgets";

export const metadata: Metadata = { title: "Budgets" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <BudgetsPage searchParams={searchParams} />;
}
