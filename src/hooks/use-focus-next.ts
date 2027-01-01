"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

export function useFocusNext(): (elementId: string) => void {
  const next = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (next.current === null) return;
    document.getElementById(next.current)?.focus();
    next.current = null;
  });

  return useCallback((elementId) => {
    next.current = elementId;
  }, []);
}
