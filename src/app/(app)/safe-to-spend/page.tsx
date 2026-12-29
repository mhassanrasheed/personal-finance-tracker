import type { Metadata } from "next";
import { SafeToSpendPage } from "@/features/safe-to-spend";

export const metadata: Metadata = { title: "Safe to spend" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <SafeToSpendPage params={await searchParams} />;
}
