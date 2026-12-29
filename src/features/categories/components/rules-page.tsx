import { EmptyState } from "@/components/ui";
import { loadRules } from "../server/queries";
import { PageTop } from "./page-top";
import { RuleList } from "./rule-list";

export async function RulesPage() {
  const rules = await loadRules();
  return (
    <>
      <PageTop current="rules" />
      {rules.length === 0 ? (
        <EmptyState>No rules yet. Tick &ldquo;Every payment to this shop&rdquo; when you choose a payment&rsquo;s category to make one.</EmptyState>
      ) : (
        <RuleList rules={rules} />
      )}
    </>
  );
}
