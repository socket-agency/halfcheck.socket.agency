"use client";

import { useCallback, useEffect, useState } from "react";
import { upload } from "@vercel/blob/client";
import { apiFetch } from "@/lib/api-client";
import { taskApi, type ProjectScope } from "@/lib/api-paths";
import { attachmentBlobPath } from "@/lib/attachments";
import type { Attachment } from "@/lib/types";

export function uploadToTaskFolder(
  taskId: string,
  handleUploadUrl: string,
  file: File,
  contentType: string,
  onProgress?: (percentage: number) => void,
) {
  return upload(attachmentBlobPath(taskId, file.name), file, {
    access: "private",
    handleUploadUrl,
    contentType,
    onUploadProgress: ({ percentage }) => onProgress?.(percentage),
  });
}

export function useAttachments(scope: ProjectScope, taskId: string) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const url = `${taskApi(scope, taskId)}/attachments`;

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<{ attachments: Attachment[] }>(url);
      setAttachments(data.attachments);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load attachments");
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /**
   * Streams the file straight to the blob store under the task's folder (the
   * route only signs uploads for that prefix), then registers it by URL; the
   * server reads type and size back from the store rather than trusting us.
   */
  const uploadAttachment = useCallback(
    async (file: File, contentType: string, onProgress?: (percentage: number) => void): Promise<Attachment> => {
      const blob = await uploadToTaskFolder(taskId, url, file, contentType, onProgress);
      const { attachment } = await apiFetch<{ attachment: Attachment }>(url, {
        json: { url: blob.url, filename: file.name },
      });
      setAttachments((prev) => [...prev, attachment]);
      return attachment;
    },
    [taskId, url],
  );

  const deleteAttachment = useCallback(
    async (attachmentId: string) => {
      await apiFetch(`${url}/${encodeURIComponent(attachmentId)}`, { method: "DELETE" });
      setAttachments((prev) => prev.filter((candidate) => candidate.id !== attachmentId));
    },
    [url],
  );

  return { attachments, loading, error, refresh, uploadAttachment, deleteAttachment };
}
