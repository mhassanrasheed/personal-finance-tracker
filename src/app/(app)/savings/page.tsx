import type { Metadata } from "next";
import { SavingsPage } from "@/features/savings";

export const metadata: Metadata = { title: "Savings" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <SavingsPage params={await searchParams} />;
}
