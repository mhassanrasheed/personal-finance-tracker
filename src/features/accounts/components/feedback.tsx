import { Notice } from "@/components/ui";
import type { ConnectState } from "../server/actions";

/** How a connect, sync or disconnect went. */
export function Feedback({ state }: { state: ConnectState }) {
  if (!state) return null;
  return (
    <Notice tone={state.ok ? "success" : "error"} plain>
      {state.ok ? state.message : state.error}
    </Notice>
  );
}
