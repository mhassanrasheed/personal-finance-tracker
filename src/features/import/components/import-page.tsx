import { Card, PageHeader } from "@/components/ui";
import { requireSession } from "@/features/auth";
import { ImportForm } from "./import-form";

const BANKS = [
  { name: "Monzo", note: "Uses Monzo's own transaction ids. Spending abroad keeps the original currency. For a Monzo Flex export, choose Monzo Flex as the account." },
  { name: "Starling", note: "Identical rows are told apart by the running balance." },
  { name: "Barclays", note: "The account number column is discarded on import." },
  { name: "American Express", note: "Purchases are stored as money out, payments as money in." },
];

export async function ImportPage() {
  await requireSession();
  return (
    <>
      <PageHeader title="Import" description="Load CSV exports from your banks. Re-importing a file or an overlapping period never adds duplicates." />
      <Card className="mb-8">
        <ImportForm />
      </Card>
      <section>
        <h2 className="mb-3 text-sm font-medium text-ink">Supported exports</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {BANKS.map((b) => (
            <li key={b.name} className="rounded-xl border border-line bg-surface p-4 text-sm">
              <p className="font-medium">{b.name}</p>
              <p className="mt-1 text-muted">{b.note}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted">
          Download a CSV of your transactions from each bank&apos;s app or website. The bank is detected from the file&apos;s
          columns. The file is read on this computer and is not kept after import; account numbers and addresses in it are
          discarded.
        </p>
      </section>
    </>
  );
}
