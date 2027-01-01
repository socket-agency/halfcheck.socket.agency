"use client";

import { useCallback } from "react";
import { upload } from "@vercel/blob/client";
import { useFollowedList } from "@/hooks/use-followed-list";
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
  const url = `${taskApi(scope, taskId)}/attachments`;
  const { items: attachments, loading, error, guard, setItems, follow } = useFollowedList<Attachment>({
    url,
    field: "attachments",
    failureText: "Could not load attachments",
  });

  /**
   * Streams the file straight to the blob store under the task's folder (the
   * route only signs uploads for that prefix), then registers it by URL; the
   * server reads type and size back from the store rather than trusting us.
   */
  const uploadAttachment = useCallback(
    async (file: File, contentType: string, onProgress?: (percentage: number) => void): Promise<Attachment> => {
      const blob = await uploadToTaskFolder(taskId, url, file, contentType, onProgress);
      return guard.whileSaving(async () => {
        const { attachment } = await apiFetch<{ attachment: Attachment }>(url, {
          json: { url: blob.url, filename: file.name },
        });
        setItems((prev) => [...prev, attachment]);
        return attachment;
      });
    },
    [taskId, url, guard, setItems],
  );

  const deleteAttachment = useCallback(
    (attachmentId: string) =>
      guard.whileSaving(async () => {
        await apiFetch(`${url}/${encodeURIComponent(attachmentId)}`, { method: "DELETE" });
        setItems((prev) => prev.filter((candidate) => candidate.id !== attachmentId));
      }),
    [url, guard, setItems],
  );

  return { attachments, loading, error, follow, uploadAttachment, deleteAttachment };
}
