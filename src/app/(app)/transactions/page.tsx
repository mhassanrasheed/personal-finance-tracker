import type { Metadata } from "next";
import { TransactionsPage } from "@/features/transactions";

export const metadata: Metadata = { title: "Transactions" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <TransactionsPage searchParams={searchParams} />;
}
