import { Notice } from "@/components/ui";
import type { LoanFormState } from "../server/actions";

/** How a change went, under its form. */
export function FormNotice({ state }: { state: LoanFormState }) {
  if (!state) return null;
  return (
    <Notice tone={state.ok ? "success" : "error"} plain>
      {state.ok ? state.message : state.error}
    </Notice>
  );
}
