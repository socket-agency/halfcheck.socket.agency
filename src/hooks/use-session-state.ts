"use client";

import { useSyncExternalStore } from "react";
import { sessionState, type SessionEntry, type SessionState } from "@/lib/session-view";

const MINUTE_MS = 60_000;

function everyMinute(onTick: () => void) {
  const timer = setInterval(onTick, MINUTE_MS);
  return () => clearInterval(timer);
}

const currentMinute = () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;
const unknownUntilHydrated = () => null;

export function useSessionState(session: SessionEntry): SessionState {
  const minute = useSyncExternalStore(everyMinute, currentMinute, unknownUntilHydrated);
  return minute === null ? session.state : sessionState(session, new Date(minute));
}
