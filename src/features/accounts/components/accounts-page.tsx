import Link from "next/link";
import { EmptyState, Notice, PageHeader } from "@/components/ui";
import { loadAccounts } from "../server/queries";
import { ENABLE_BANKING_BANKS } from "../server/deps";
import { ConnectBanks } from "./connect-banks";
import { ConnectionCard } from "./connection-card";
import { signInResult } from "./labels";
import { OtherAccounts } from "./other-accounts";
import { ConnectionSummary } from "@/domain/connections";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const bankName = (id: string) => Object.entries(ENABLE_BANKING_BANKS).find(([key]) => key === id)?.[1].label;

/** Accounts: your banks, then accounts filled from files, then the ways to connect, and hidden accounts last. */
export async function AccountsPage({ searchParams }: { searchParams: SearchParams }) {
  const [{ connections, fromFiles, hidden }, params] = await Promise.all([loadAccounts(), searchParams]);
  const result = signInResult(params, bankName);

  return (
    <>
      <PageHeader title="Accounts" description="Your banks, when they last synced, and what's in each account." />
      {result && (
        <Notice tone={result.ok ? "success" : "error"} className="mb-6">
          {result.text}
        </Notice>
      )}
      <div className="space-y-10">
        <section aria-labelledby="banks">
          <h2 id="banks" className="mb-3 text-base font-medium">
            Banks
          </h2>
          {connections.length === 0 ? (
            <EmptyState>No bank connected yet. Connect one below and it syncs by itself.</EmptyState>
          ) : (
            <ul className="space-y-4">
              {connections.map((c: ConnectionSummary) => (
                <ConnectionCard key={c.id} connection={c} />
              ))}
            </ul>
          )}
        </section>
        <OtherAccounts
          id="files"
          title="From CSV files"
          description={
            <>
              Not connected to a bank, so these change only when you{" "}
              <Link href="/import" className="text-accent hover:underline">
                import a file
              </Link>
              .
            </>
          }
          accounts={fromFiles}
        />
        <ConnectBanks connections={connections} />
        <OtherAccounts id="hidden" title="Hidden accounts" description="Left out of the Overview and the account filter." accounts={hidden} />
      </div>
    </>
  );
}
