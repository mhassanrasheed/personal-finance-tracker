import type { Metadata } from "next";
import { SubscriptionsPage } from "@/features/recurring";

export const metadata: Metadata = { title: "Subscriptions" };

export default function Page() {
  return <SubscriptionsPage />;
}
