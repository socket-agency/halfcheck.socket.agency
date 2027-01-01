"use client";

import { useEffect, useEffectEvent } from "react";
import type { FollowAnswer } from "@/lib/live-answer";
import { startLiveRefresh } from "@/lib/live-refresh";

export function useLiveRefresh(follow: () => Promise<FollowAnswer>) {
  const refetch = useEffectEvent(async () => {
    const answer = await follow();
    return answer === "ended" ? answer : answer === "changed";
  });
  useEffect(() => startLiveRefresh(() => refetch(), { window, document }), []);
}
