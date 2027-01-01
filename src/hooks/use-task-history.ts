"use client";

import { useCallback, useRef } from "react";
import { useAttachments } from "@/hooks/use-attachments";
import { useComments } from "@/hooks/use-comments";
import { useTaskEvents } from "@/hooks/use-task-events";
import type { ProjectScope } from "@/lib/api-paths";
import type { FollowAnswer } from "@/lib/live-answer";
import type { TaskEventWithActor } from "@/lib/types";

export function useTaskHistory(scope: ProjectScope, taskId: string) {
  const events = useTaskEvents(scope, taskId);
  const comments = useComments(scope, taskId);
  const files = useAttachments(scope, taskId);
  const eventsMatchedByCommentsAndFiles = useRef<TaskEventWithActor[] | null>(null);

  const { currentEvents, follow: followEvents } = events;
  const { follow: followComments } = comments;
  const { follow: followFiles } = files;

  const follow = useCallback(async (signal?: AbortSignal): Promise<FollowAnswer> => {
    const answer = await followEvents(signal);
    const seen = currentEvents();
    if (seen !== eventsMatchedByCommentsAndFiles.current) {
      const answers = await Promise.all([followComments(signal), followFiles(signal)]);
      if (answers.includes("missed")) return "missed";
      if (!answers.includes("ended")) eventsMatchedByCommentsAndFiles.current = seen;
    }
    return answer;
  }, [currentEvents, followEvents, followComments, followFiles]);

  return { events, comments, files, follow };
}

export type TaskHistory = ReturnType<typeof useTaskHistory>;
