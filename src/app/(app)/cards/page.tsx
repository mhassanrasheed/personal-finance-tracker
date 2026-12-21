import type { Metadata } from "next";
import { CardsPage } from "@/features/cards";

export const metadata: Metadata = { title: "Cards" };

export default function Page() {
  return <CardsPage />;
}
