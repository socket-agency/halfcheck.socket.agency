"use client";

import { useCallback } from "react";
import { useFollowedList } from "@/hooks/use-followed-list";
import { apiFetch } from "@/lib/api-client";
import { taskApi, type ProjectScope } from "@/lib/api-paths";
import type { CommentWithAuthor } from "@/lib/types";

export function useComments(scope: ProjectScope, taskId: string) {
  const url = `${taskApi(scope, taskId)}/comments`;
  const { items: comments, loading, error, guard, setItems, follow } = useFollowedList<CommentWithAuthor>({
    url,
    field: "comments",
    failureText: "Could not load comments",
  });

  const addComment = useCallback(
    (body: string): Promise<CommentWithAuthor> =>
      guard.whileSaving(async () => {
        const { comment } = await apiFetch<{ comment: CommentWithAuthor }>(url, { json: { body } });
        setItems((prev) => [...prev, comment]);
        return comment;
      }),
    [url, guard, setItems],
  );

  return { comments, loading, error, follow, addComment };
}
