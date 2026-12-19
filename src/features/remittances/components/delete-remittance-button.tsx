"use client";

import { useState } from "react";
import { deleteRemittance } from "../server/actions";

/** Two clicks to delete, so a stray click doesn't remove a record. The bank payment is never deleted. */
export function DeleteRemittanceButton({ id }: { id: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <form action={deleteRemittance}>
      <input type="hidden" name="id" value={id} />
      {armed ? (
        <button type="submit" className="text-xs font-medium text-negative hover:underline">
          Click again to delete
        </button>
      ) : (
        <button type="button" onClick={() => setArmed(true)} className="text-xs text-muted hover:text-negative hover:underline">
          Delete
        </button>
      )}
    </form>
  );
}
