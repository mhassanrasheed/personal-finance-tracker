import { PageHeader } from "@/components/ui";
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
      <section className="mb-8 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <ImportForm />
      </section>
      <section>
        <h2 className="mb-3 text-sm font-medium text-zinc-700 dark:text-zinc-300">Supported exports</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {BANKS.map((b) => (
            <li key={b.name} className="rounded-xl border border-zinc-200 p-4 text-sm dark:border-zinc-800">
              <p className="font-medium">{b.name}</p>
              <p className="mt-1 text-zinc-500">{b.note}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-zinc-500">
          Download a CSV of your transactions from each bank&apos;s app or website. The bank is detected from the file&apos;s
          columns. The file is read on this computer and is not kept after import; account numbers and addresses in it are
          discarded.
        </p>
      </section>
    </>
  );
}
