"use client";

import { useFollowedList } from "@/hooks/use-followed-list";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { apiFetch } from "@/lib/api-client";
import { projectApi, type ProjectScope } from "@/lib/api-paths";
import { onlySeenAgain, withEndedSession, type SessionEntry, type SessionListItem } from "@/lib/session-view";
import { useWorkspace } from "../../_components/workspace-provider";

const isNews = (shown: readonly SessionListItem[], fresh: readonly SessionListItem[]) => !onlySeenAgain(shown, fresh);

export function useSessions(scope: ProjectScope, projectId: string, wanted: boolean) {
  const url = `${projectApi(scope)}/sessions`;
  const { changeWorkspace } = useWorkspace();
  const { items: sessions, loading, error, refresh, follow, guard, setItems } = useFollowedList<SessionListItem>({
    url,
    field: "sessions",
    failureText: "Could not load sessions",
    enabled: wanted,
    countsAsChange: isNews,
  });
  useLiveRefresh(async (signal) => (wanted ? follow(signal) : "unchanged"), {
    shows: (change) => wanted && change.projectId === projectId,
  });

  async function end(sessionId: string) {
    const save = () => apiFetch<{ session: SessionEntry }>(`${url}/${encodeURIComponent(sessionId)}`, { method: "PATCH", json: { ended: true } });
    const { session } = await guard.whileSaving(() =>
      changeWorkspace(save, (workspace) => ({
        ...workspace,
        projects: workspace.projects.map((project) =>
          project.id === projectId ? { ...project, sessions: project.sessions.filter(({ id }) => id !== sessionId) } : project,
        ),
      })),
    );
    setItems((listed) => withEndedSession(listed, session));
  }

  return { sessions, loading, error, refresh, end };
}
