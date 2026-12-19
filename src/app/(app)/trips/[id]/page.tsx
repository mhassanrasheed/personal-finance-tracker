import type { Metadata } from "next";
import { TripDetailPage } from "@/features/trips";

export const metadata: Metadata = { title: "Trip" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  return <TripDetailPage id={id} searchParams={searchParams} />;
}
