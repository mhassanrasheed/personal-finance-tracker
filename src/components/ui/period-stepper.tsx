import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

const arrow = "flex size-10 items-center justify-center rounded-lg md:size-9";
const link = `${arrow} text-secondary hover:bg-raised hover:text-ink`;

/** The period a page shows, with arrows to the ones either side. No `nextHref` on the latest one. */
export function PeriodStepper({ title, unit, previousHref, nextHref }: { title: string; unit: string; previousHref: string; nextHref?: string }) {
  return (
    <div className="flex items-center gap-1">
      <Link href={previousHref} aria-label={`Previous ${unit}`} className={`${link} -ml-2`}>
        <ChevronLeft className="size-4" aria-hidden />
      </Link>
      <h2 className="text-base font-medium">{title}</h2>
      {nextHref ? (
        <Link href={nextHref} aria-label={`Next ${unit}`} className={link}>
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <span className={`${arrow} text-line-strong`} aria-hidden>
          <ChevronRight className="size-4" />
        </span>
      )}
    </div>
  );
}
