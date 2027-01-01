"use client";

import { useState } from "react";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { useTasksChanged } from "@/hooks/use-tasks-changed";
import { apiFetch, endedAccess } from "@/lib/api-client";
import { answerDeadline, createAnswerGuard, sameContent, type FollowAnswer } from "@/lib/live-answer";
import { OVERVIEW_PACE, STRUCTURE_ONLY, type LiveRefreshOptions } from "@/lib/live-refresh";

const FOLLOWED: Record<"everything" | "structure", LiveRefreshOptions> = {
  everything: { pace: OVERVIEW_PACE },
  structure: STRUCTURE_ONLY,
};

export function useFollowedValue<T extends object>(url: string, rendered: T, follows: keyof typeof FOLLOWED): T {
  const [followed, setFollowed] = useState({ rendered, value: rendered });
  const [guard] = useState(createAnswerGuard);
  if (followed.rendered !== rendered) setFollowed({ rendered, value: rendered });

  async function follow(signal?: AbortSignal): Promise<FollowAnswer> {
    const request = guard.startRequest();
    try {
      const fresh = await apiFetch<T>(url, { signal: answerDeadline(signal) });
      if (!request.accept()) return "missed";
      if (sameContent(followed.value, fresh)) return "unchanged";
      setFollowed((latest) => (latest.rendered === rendered ? { rendered, value: fresh } : latest));
      return "changed";
    } catch (failure) {
      return !signal?.aborted && endedAccess(failure) ? "ended" : "missed";
    }
  }

  useLiveRefresh(follow, FOLLOWED[follows]);
  useTasksChanged(() => {
    if (follows === "everything") void follow();
  });

  return followed.value;
}
