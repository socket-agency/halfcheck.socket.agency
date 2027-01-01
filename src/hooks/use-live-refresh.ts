"use client";

import { useEffect, useEffectEvent } from "react";
import type { FollowAnswer } from "@/lib/live-answer";
import { startLiveRefresh } from "@/lib/live-refresh";

export function useLiveRefresh(follow: (signal: AbortSignal) => Promise<FollowAnswer>) {
  const refetch = useEffectEvent(async (signal: AbortSignal) => {
    const answer = await follow(signal);
    return answer === "ended" ? answer : answer === "changed";
  });
  useEffect(() => startLiveRefresh((signal) => refetch(signal), { window, document }), []);
}
