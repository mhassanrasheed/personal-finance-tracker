import Link from "next/link";
import { Notice } from "@/components/ui";
import type { DataGap } from "@/domain/connections";
import { recentDay } from "./labels";

const WHY: Record<Exclude<DataGap["reason"], "file">, string> = {
  reconnect: "needs reconnecting, ",
  failing: "syncs are failing, ",
  late: "",
};

function describe(g: DataGap, today: string): string {
  if (g.reason !== "file") return `${WHY[g.reason]}data up to ${recentDay(g.dataTo, today)}`;
  const last = `last payment on ${recentDay(g.dataTo, today)}`;
  return g.lastImportedOn ? `${last}, last import on ${recentDay(g.lastImportedOn, today)}` : last;
}

const link = "font-medium whitespace-nowrap underline underline-offset-2";

/** Which banks have stopped updating or need a new file, and where to fix it. Nothing when all is well. */
export function DataNotice({ gaps, unsorted, today }: { gaps: readonly DataGap[]; unsorted: boolean; today: string }) {
  if (gaps.length === 0 && !unsorted) return null;
  return (
    <Notice tone="warning" className="mb-6">
      <ul className="space-y-1">
        {gaps.map((g) => (
          <li key={g.id}>
            {g.name}: {describe(g, today)}.{" "}
            <Link href={g.reason === "file" ? "/import" : "/accounts"} className={link}>
              {g.reason === "file" ? "Import a file" : g.reason === "reconnect" ? "Reconnect" : "See Accounts"}
            </Link>
          </li>
        ))}
        {unsorted && <li>New transactions couldn&apos;t be sorted, so these totals may be wrong. The app tries again every 15 minutes.</li>}
      </ul>
    </Notice>
  );
}
