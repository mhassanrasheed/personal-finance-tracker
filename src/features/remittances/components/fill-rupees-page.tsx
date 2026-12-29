import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { totalPaidMinor } from "@/domain/remittances";
import { loadMissingRupees } from "../server/queries";
import { FillRupeesForm } from "./fill-rupees-form";

/** Every transfer with no rupees entered, on one form, so a whole imported statement can be done in one go. */
export async function FillRupeesPage() {
  const rows = await loadMissingRupees();
  return (
    <>
      <PageHeader title="Enter rupees received" description="LemFi's statement leaves out the rupees and the fee. Copy them from each transfer in the LemFi app." />
      <p className="mb-4 text-sm">
        <Link href="/remittances" className="text-accent hover:underline">
          Back to remittances
        </Link>
      </p>
      {/* The form stays when the last row is saved, to say so. */}
      <FillRupeesForm rows={rows.map((r) => ({ id: r.id, sentOn: r.sentOn, recipient: r.recipientName, paidMinor: totalPaidMinor(r), feeMinor: r.feeMinor }))} />
      {rows.length === 0 && <EmptyState>Every transfer has its rupees entered.</EmptyState>}
    </>
  );
}
