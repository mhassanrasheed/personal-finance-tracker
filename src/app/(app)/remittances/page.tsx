import type { Metadata } from "next";
import { RemittancesPage } from "@/features/remittances";

export const metadata: Metadata = { title: "Remittances" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <RemittancesPage searchParams={searchParams} />;
}
