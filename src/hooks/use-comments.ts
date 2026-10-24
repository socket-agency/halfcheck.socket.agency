"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { taskApi, type ProjectScope } from "@/lib/api-paths";
import type { CommentWithAuthor } from "@/lib/types";

export function useComments(scope: ProjectScope, taskId: string) {
  const [comments, setComments] = useState<CommentWithAuthor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const url = `${taskApi(scope, taskId)}/comments`;

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<{ comments: CommentWithAuthor[] }>(url);
      setComments(data.comments);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load comments");
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const addComment = useCallback(
    async (body: string): Promise<CommentWithAuthor> => {
      const { comment } = await apiFetch<{ comment: CommentWithAuthor }>(url, { json: { body } });
      setComments((prev) => [...prev, comment]);
      return comment;
    },
    [url],
  );

  return { comments, loading, error, refresh, addComment };
}
