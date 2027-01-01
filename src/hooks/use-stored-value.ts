"use client";

import { useCallback, useSyncExternalStore } from "react";
import { createStoredValues } from "@/lib/stored-values";

const CHANGED_IN_THIS_TAB = "stored-value-changed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED_IN_THIS_TAB, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED_IN_THIS_TAB, onChange);
  };
}

const values = createStoredValues(() => window.localStorage);

export function useStoredValue(key: string): [string | null, (change: (stored: string | null) => string) => void] {
  const stored = useSyncExternalStore(
    subscribe,
    () => values.read(key),
    () => null,
  );
  const update = useCallback(
    (change: (stored: string | null) => string) => {
      values.write(key, change(values.read(key)));
      window.dispatchEvent(new Event(CHANGED_IN_THIS_TAB));
    },
    [key],
  );
  return [stored, update];
}
