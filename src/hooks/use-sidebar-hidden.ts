"use client";

import { useCallback, useSyncExternalStore } from "react";
import { sidebarCookie, sidebarHiddenInCookies } from "@/lib/sidebar-preference";

const CHANGED_IN_THIS_TAB = "sidebar-changed";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED_IN_THIS_TAB, onChange);
  return () => window.removeEventListener(CHANGED_IN_THIS_TAB, onChange);
}

export function useSidebarHidden(hiddenOnServer: boolean): [boolean, (hidden: boolean) => void] {
  const hidden = useSyncExternalStore(
    subscribe,
    () => sidebarHiddenInCookies(document.cookie),
    () => hiddenOnServer,
  );
  const setHidden = useCallback((next: boolean) => {
    document.cookie = sidebarCookie(next);
    window.dispatchEvent(new Event(CHANGED_IN_THIS_TAB));
  }, []);
  return [hidden, setHidden];
}
