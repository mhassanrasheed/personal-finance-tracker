"use client";

import { useState } from "react";
import { deleteTrip } from "../server/actions";

/** Two clicks to delete, so a stray click doesn't remove a trip. Transactions are never deleted. */
export function DeleteTripButton({ id }: { id: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <form action={deleteTrip}>
      <input type="hidden" name="id" value={id} />
      {armed ? (
        <button type="submit" className="text-sm font-medium text-negative hover:underline">
          Click again to delete this trip
        </button>
      ) : (
        <button type="button" onClick={() => setArmed(true)} className="text-sm text-muted hover:text-negative hover:underline">
          Delete trip
        </button>
      )}
    </form>
  );
}
