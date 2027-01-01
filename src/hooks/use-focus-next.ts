"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

export function useFocusNext(): (...candidateIds: string[]) => void {
  const next = useRef<string[] | null>(null);

  useLayoutEffect(() => {
    if (next.current === null) return;
    const candidates = next.current.map((id) => document.getElementById(id));
    candidates.find((element) => element !== null)?.focus();
    next.current = null;
  });

  return useCallback((...candidateIds) => {
    next.current = candidateIds;
  }, []);
}
