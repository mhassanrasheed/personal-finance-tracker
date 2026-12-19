"use client";

import { useState } from "react";
import { deleteLoanEntry } from "../server/actions";

/** Two clicks to delete an entry added by hand, so a stray click doesn't remove it. */
export function DeleteEntryButton({ id }: { id: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <form action={deleteLoanEntry}>
      <input type="hidden" name="id" value={id} />
      {armed ? (
        <button type="submit" className="text-sm font-medium text-negative hover:underline">
          Click again to delete
        </button>
      ) : (
        <button type="button" onClick={() => setArmed(true)} className="text-sm text-muted hover:text-negative hover:underline">
          Delete entry
        </button>
      )}
    </form>
  );
}
