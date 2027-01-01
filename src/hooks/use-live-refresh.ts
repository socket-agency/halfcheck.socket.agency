"use client";

import { useEffect, useEffectEvent } from "react";
import type { FollowAnswer } from "@/lib/live-answer";
import { liveFeed, type LiveChange } from "@/lib/live-feed";
import { startLiveRefresh, type LiveRefreshOptions, type Refetched } from "@/lib/live-refresh";

const REFETCHED: Record<FollowAnswer, Refetched> = { changed: true, unchanged: false, missed: "missed", ended: "ended" };

export function useLiveRefresh(
  follow: (signal: AbortSignal) => Promise<FollowAnswer>,
  { shows, pace }: LiveRefreshOptions = {},
) {
  const refetch = useEffectEvent(async (signal: AbortSignal) => REFETCHED[await follow(signal)]);
  const showsChange = useEffectEvent((change: LiveChange) => shows?.(change) ?? true);
  useEffect(
    () =>
      startLiveRefresh(
        (signal) => refetch(signal),
        { window, document, feed: liveFeed },
        { shows: (change) => showsChange(change), pace },
      ),
    [pace],
  );
}
