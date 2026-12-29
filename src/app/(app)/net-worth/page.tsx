import type { Metadata } from "next";
import { NetWorthPage } from "@/features/net-worth";

export const metadata: Metadata = { title: "Net worth" };

export default function Page() {
  return <NetWorthPage />;
}
