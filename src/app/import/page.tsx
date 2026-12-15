import { ComingSoon, PageHeader } from "@/components/page-header";

export default function ImportPage() {
  return (
    <>
      <PageHeader title="Import" description="Load bank CSV exports and statements." />
      <ComingSoon milestone="Milestone 1">CSV import for Barclays, Amex, Monzo and Starling</ComingSoon>
    </>
  );
}
