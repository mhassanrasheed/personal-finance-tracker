import Form from "next/form";
import Link from "next/link";
import { Button, Field, Input } from "@/components/ui";
import type { CardsMode } from "@/domain/safe-to-spend";
import { hrefFor } from "./labels";

/** Picks another day for the money to last until. `first` and `last` are the days that can be picked. */
export function UntilForm({ cards, picked, first, last }: { cards: CardsMode; picked: string | null; first: string; last: string }) {
  return (
    <Form action="/safe-to-spend" scroll={false} className="flex flex-wrap items-end gap-3">
      {cards === "owed" && <input type="hidden" name="cards" value="owed" />}
      <Field label="Last until">
        <Input key={picked ?? "none"} type="date" name="until" min={first} max={last} defaultValue={picked ?? undefined} required className="w-44" />
      </Field>
      <Button type="submit" variant="secondary">
        Show
      </Button>
      {picked && (
        <Link href={hrefFor(cards, null)} scroll={false} className="flex h-10 items-center text-sm text-accent hover:underline md:h-9">
          Back to payday
        </Link>
      )}
    </Form>
  );
}
