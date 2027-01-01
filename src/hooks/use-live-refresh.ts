"use client";

import { useEffect, useEffectEvent } from "react";
import type { FollowAnswer } from "@/lib/live-answer";
import { startLiveRefresh } from "@/lib/live-refresh";

export function useLiveRefresh(follow: () => Promise<FollowAnswer>) {
  const refetch = useEffectEvent(async () => (await follow()) === "changed");
  useEffect(() => startLiveRefresh(() => refetch(), { window, document }), []);
}
