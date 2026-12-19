import { Card, cardClass, PageHeader } from "@/components/ui";
import { requireSession } from "@/features/auth";
import { ImportForm } from "./import-form";

const BANKS = [
  { name: "Monzo", note: "A Flex export looks the same as a current account one, so choose Monzo Flex above for it. Spending abroad keeps its original currency." },
  { name: "Starling", note: "Nothing to choose. Not needed while Starling is connected." },
  { name: "Barclays", note: "Nothing to choose. The account number in the file is not kept. Not needed while Barclays is connected." },
  { name: "American Express", note: "Nothing to choose. Card member names and addresses are not kept. Not needed while American Express is connected." },
];

/** Import: a place for the file, what it was taken for, and the exports the app can read. */
export async function ImportPage() {
  await requireSession();
  return (
    <>
      <PageHeader title="Import" description="Add transactions from a bank's CSV export. Importing the same file or days again never adds anything twice." />
      <Card className="sm:p-6">
        <ImportForm />
      </Card>
      <section aria-labelledby="formats" className="mt-10">
        <h2 id="formats" className="text-base font-medium">
          Exports it can read
        </h2>
        <p className="mt-1 mb-3 max-w-2xl text-sm text-muted">
          Download a CSV of your transactions from your bank&rsquo;s app or website. The bank is recognised by the file&rsquo;s columns. The file itself is read on this computer and not kept.
        </p>
        <ul className={`divide-y divide-line text-sm ${cardClass}`}>
          {BANKS.map((b) => (
            <li key={b.name} className="grid gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:px-5">
              <h3 className="font-medium">{b.name}</h3>
              <p className="text-muted">{b.note}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
