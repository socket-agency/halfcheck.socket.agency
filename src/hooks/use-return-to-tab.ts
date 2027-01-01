"use client";

import { useEffect, useEffectEvent } from "react";

export function useReturnToTab(onReturn: () => void) {
  const notify = useEffectEvent(onReturn);
  useEffect(() => {
    const listener = () => {
      if (!document.hidden) notify();
    };
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  }, []);
}
