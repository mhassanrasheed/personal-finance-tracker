import type { Metadata } from "next";
import { OverviewPage } from "@/features/overview";

export const metadata: Metadata = { title: "Overview" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <OverviewPage searchParams={searchParams} />;
}
