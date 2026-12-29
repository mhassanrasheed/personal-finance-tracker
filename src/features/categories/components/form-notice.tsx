"use client";

import { useEffect, useRef } from "react";
import { Notice } from "@/components/ui";
import type { FormState } from "../server/actions";

/** `reveal` scrolls to it, for a form further down the page. */
export function FormNotice({ state, reveal = false, className }: { state: FormState; reveal?: boolean; className?: string }) {
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state && reveal) at.current?.scrollIntoView({ block: "center" });
  }, [state, reveal]);
  if (!state) return null;
  return (
    <div ref={at} className={className}>
      <Notice tone={state.ok ? "success" : "error"} plain>
        {state.ok ? state.message : state.error}
      </Notice>
    </div>
  );
}
