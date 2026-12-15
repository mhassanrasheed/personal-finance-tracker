import { ComingSoon, PageHeader } from "@/components/page-header";

export default function AccountsPage() {
  return (
    <>
      <PageHeader title="Accounts" description="Connections, balances and sync status." />
      <ComingSoon milestone="Milestone 2">Monzo, Starling, Barclays and Amex connections</ComingSoon>
    </>
  );
}
