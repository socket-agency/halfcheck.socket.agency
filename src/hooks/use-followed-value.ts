"use client";

import { useState } from "react";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { useTasksChanged } from "@/hooks/use-tasks-changed";
import { apiFetch, endedAccess } from "@/lib/api-client";
import { answerDeadline, createAnswerGuard, sameContent, type FollowAnswer } from "@/lib/live-answer";
import { OVERVIEW_PACE } from "@/lib/live-refresh";

export function useFollowedValue<T extends object>(url: string, rendered: T): T {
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

  useLiveRefresh(follow, { pace: OVERVIEW_PACE });
  useTasksChanged(() => void follow());

  return followed.value;
}
