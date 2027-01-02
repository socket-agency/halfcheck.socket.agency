"use client";

import { useFollowedList } from "@/hooks/use-followed-list";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { projectApi, type ProjectScope } from "@/lib/api-paths";
import type { SessionListItem } from "@/lib/session-view";

export function useSessions(scope: ProjectScope, projectId: string, wanted: boolean) {
  const { items: sessions, loading, error, refresh, follow } = useFollowedList<SessionListItem>({
    url: `${projectApi(scope)}/sessions`,
    field: "sessions",
    failureText: "Could not load sessions",
    enabled: wanted,
  });
  useLiveRefresh(async (signal) => (wanted ? follow(signal) : "unchanged"), {
    shows: (change) => wanted && change.projectId === projectId,
  });
  return { sessions, loading, error, refresh };
}
