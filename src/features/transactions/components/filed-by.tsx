import Link from "next/link";
import type { FiledBy as Filing } from "@/domain/categorisation";

const REASONS: Record<Exclude<Filing["by"], "rule">, string> = {
  you: "You chose this category",
  ai: "Filed by an AI review file",
  bank: "Filed by the bank's own category",
  lemfi: "Filed as a LemFi transfer",
  type: "Filed by its type",
  platform: "Filed as a known investment platform",
  "settle-up": "Filed as a Splitwise settle-up",
  "known-shop": "Filed as a well-known shop",
  usual: "Filed under this shop's usual category",
  automatic: "Filed automatically",
  nothing: "Nothing has filed this yet",
};

const RULES = { you: "your rule", ai: "the AI review rule", learned: "the learned rule" } as const;

/** Says what put a payment in its category, with a link to the rule when it was one. */
export function FiledBy({ filing }: { filing: Filing }) {
  return (
    <p className="mt-3 text-muted">
      {filing.by === "rule" ? (
        <>
          Filed by{" "}
          <Link href={`/categories/rules#rule-${filing.ruleId}`} className="text-accent hover:underline">
            {RULES[filing.maker]} for {filing.name}
          </Link>
        </>
      ) : (
        REASONS[filing.by]
      )}
    </p>
  );
}
