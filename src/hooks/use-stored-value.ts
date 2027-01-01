"use client";

import { useCallback, useSyncExternalStore } from "react";

const CHANGED_IN_THIS_TAB = "stored-value-changed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED_IN_THIS_TAB, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED_IN_THIS_TAB, onChange);
  };
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useStoredValue(key: string): [string | null, (change: (stored: string | null) => string) => void] {
  const stored = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const update = useCallback(
    (change: (stored: string | null) => string) => {
      try {
        window.localStorage.setItem(key, change(read(key)));
      } catch {
        return;
      }
      window.dispatchEvent(new Event(CHANGED_IN_THIS_TAB));
    },
    [key],
  );
  return [stored, update];
}
