import type { Metadata } from "next";
import { TaxYearPage } from "@/features/tax-year";

export const metadata: Metadata = { title: "Tax year" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <TaxYearPage params={await searchParams} />;
}
