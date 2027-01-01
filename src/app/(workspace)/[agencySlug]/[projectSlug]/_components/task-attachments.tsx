"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronUp, Download, FileIcon, Loader2, Paperclip, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { TaskHistory } from "@/hooks/use-task-history";
import { attachmentFileUrl } from "@/lib/api-paths";
import { MAX_ATTACHMENT_BYTES } from "@/lib/attachments";
import { inferContentType } from "@/lib/mime";
import type { Attachment } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useProject } from "./project-provider";

const isImage = (contentType: string) => contentType.startsWith("image/");

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Thumbnail({
  attachment,
  url,
  canDelete,
  onDelete,
  onOpen,
}: {
  attachment: Attachment;
  url: string;
  canDelete: boolean;
  onDelete: () => void;
  onOpen: () => void;
}) {
  const image = isImage(attachment.contentType);
  return (
    <li className="group relative">
      {image ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Preview ${attachment.filename}`}
          className="flex h-16 w-20 items-center justify-center overflow-hidden rounded-md border border-border bg-popover outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- private API URL, not an optimizable asset */}
          <img src={url} alt="" width={80} height={64} loading="lazy" className="size-full object-cover" />
        </button>
      ) : (
        <a
          href={url}
          download={attachment.filename}
          className="flex h-16 w-20 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border border-border bg-popover px-1 outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <FileIcon aria-hidden className="size-4 text-muted-foreground" />
          <span className="w-full truncate text-center text-[10px] text-muted-foreground">{attachment.filename}</span>
        </a>
      )}
      {canDelete ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Remove ${attachment.filename}`}
          onClick={onDelete}
          className="absolute -top-1.5 -right-1.5 rounded-full bg-accent text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-primary hover:text-primary-foreground focus-visible:opacity-100"
        >
          <X />
        </Button>
      ) : null}
    </li>
  );
}

export function TaskAttachments({
  taskId,
  files,
  canDelete,
  pasteTarget,
}: {
  taskId: string;
  files: TaskHistory["files"];
  canDelete: (attachment: Attachment) => boolean;
  /** The element whose paste events should drop files here (the dialog), so the board does not react. */
  pasteTarget: React.RefObject<HTMLElement | null>;
}) {
  const { scope } = useProject();
  const { attachments, loading, error, uploadAttachment, deleteAttachment } = files;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<Map<string, number>>(new Map());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFiles = useCallback(
    async (files: Iterable<File>) => {
      for (const file of files) {
        const contentType = inferContentType(file.name, file.type);
        if (!contentType) {
          toast.error(`${file.name}: this file type is not supported`);
          continue;
        }
        if (file.size > MAX_ATTACHMENT_BYTES) {
          toast.error(`${file.name}: files are limited to ${formatSize(MAX_ATTACHMENT_BYTES)}`);
          continue;
        }
        const key = crypto.randomUUID();
        setUploads((prev) => new Map(prev).set(key, 0));
        try {
          await uploadAttachment(file, contentType, (pct) => setUploads((prev) => new Map(prev).set(key, pct)));
        } catch (failure) {
          toast.error(failure instanceof Error ? failure.message : `Could not upload ${file.name}`);
        } finally {
          setUploads((prev) => {
            const next = new Map(prev);
            next.delete(key);
            return next;
          });
        }
      }
    },
    [uploadAttachment],
  );

  useEffect(() => {
    const target = pasteTarget.current;
    if (!target) return;
    const onPaste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length === 0) return;
      event.preventDefault();
      void handleFiles(files);
    };
    target.addEventListener("paste", onPaste);
    return () => target.removeEventListener("paste", onPaste);
  }, [pasteTarget, handleFiles]);

  async function handleDelete(attachment: Attachment) {
    try {
      await deleteAttachment(attachment.id);
      if (expandedId === attachment.id) setExpandedId(null);
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "Could not remove the file");
    }
  }

  const expanded = attachments.find((a) => a.id === expandedId && isImage(a.contentType));

  return (
    <section
      aria-labelledby={`attachments-${taskId}`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragOver(false);
        void handleFiles(event.dataTransfer.files);
      }}
    >
      <h3 id={`attachments-${taskId}`} className="mb-2 flex items-center gap-1.5 text-sm font-medium">
        <Paperclip aria-hidden className="size-3.5 text-muted-foreground" />
        Attachments
        <span className="text-muted-foreground tabular-nums">({attachments.length})</span>
      </h3>

      {expanded ? (
        <figure className="mb-3 overflow-hidden rounded-lg border border-border bg-popover">
          {/* eslint-disable-next-line @next/next/no-img-element -- private API URL, not an optimizable asset */}
          <img src={attachmentFileUrl(scope, taskId, expanded.id)} alt={expanded.filename} className="max-h-[400px] w-full object-contain" />
          <figcaption className="flex items-center justify-between gap-3 px-3 py-2 text-xs text-muted-foreground">
            <span className="min-w-0 truncate">
              {expanded.filename} ({formatSize(expanded.size)})
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <Button variant="ghost" size="xs" nativeButton={false} render={<a href={attachmentFileUrl(scope, taskId, expanded.id)} download={expanded.filename} />}>
                <Download aria-hidden data-icon="inline-start" />
                Download
              </Button>
              <Button variant="ghost" size="xs" onClick={() => setExpandedId(null)}>
                <ChevronUp aria-hidden data-icon="inline-start" />
                Collapse
              </Button>
            </span>
          </figcaption>
        </figure>
      ) : null}

      {loading ? (
        <p role="status" className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
          <Loader2 aria-hidden className="size-3 animate-spin motion-reduce:animate-none" />
          Loading attachments…
        </p>
      ) : error ? (
        <p role="alert" className="py-2 text-xs text-primary">
          {error}
        </p>
      ) : null}

      <ul
        className={cn(
          "flex flex-wrap gap-2 rounded-lg border border-dashed border-transparent p-2 transition-colors",
          dragOver && "border-primary/50 bg-primary/5",
        )}
      >
        {attachments.map((attachment) => (
          <Thumbnail
            key={attachment.id}
            attachment={attachment}
            url={attachmentFileUrl(scope, taskId, attachment.id)}
            canDelete={canDelete(attachment)}
            onDelete={() => void handleDelete(attachment)}
            onOpen={() => setExpandedId(expandedId === attachment.id ? null : attachment.id)}
          />
        ))}
        {Array.from(uploads.entries()).map(([key, pct]) => (
          <li key={key} className="flex h-16 w-20 items-center justify-center rounded-md border border-border bg-popover">
            <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Uploading" className="flex flex-col items-center gap-1">
              <span className="h-1 w-10 overflow-hidden rounded-full bg-accent">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </span>
              <span className="text-[10px] text-muted-foreground tabular-nums">{Math.round(pct)}%</span>
            </div>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-16 w-20 flex-col items-center justify-center gap-0.5 rounded-md border border-dashed border-border text-muted-foreground outline-none transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Plus aria-hidden className="size-4" />
            <span className="text-[10px]">Add file</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            aria-label="Choose files to attach"
            className="sr-only"
            onChange={(event) => {
              if (event.target.files?.length) void handleFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </li>
      </ul>
      <p className="mt-1 px-2 text-[11px] text-muted-foreground">Drop files here or paste an image.</p>
    </section>
  );
}
