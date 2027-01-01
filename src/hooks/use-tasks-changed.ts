"use client";

import { useEffect, useEffectEvent } from "react";
import { TASKS_CHANGED_EVENT } from "@/lib/chat-changes";

export function useTasksChanged(onChanged: () => void) {
  const notify = useEffectEvent(onChanged);
  useEffect(() => {
    const listener = () => notify();
    window.addEventListener(TASKS_CHANGED_EVENT, listener);
    return () => window.removeEventListener(TASKS_CHANGED_EVENT, listener);
  }, []);
}
