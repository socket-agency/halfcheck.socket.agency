"use client";

import { useEffect } from "react";
import { changesApi } from "@/lib/api-paths";
import { startLiveConnection } from "@/lib/live-connection";
import { liveFeed } from "@/lib/live-feed";

export function useLiveConnection(agencySlug: string) {
  useEffect(() => startLiveConnection(changesApi(agencySlug), { window, document, feed: liveFeed }), [agencySlug]);
}
