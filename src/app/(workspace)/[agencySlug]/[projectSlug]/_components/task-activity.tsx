"use client";

import { useId, useMemo, useState } from "react";
import {
  ArrowRight,
  Ban,
  Bot,
  Calendar,
  CheckCheck,
  Clock,
  CloudOff,
  FileText,
  Flag,
  FolderGit2,
  Layers,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  ScanEye,
  Trash2,
  User,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Markdown } from "@/components/ui/markdown";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/user-avatar";
import type { TaskHistory } from "@/hooks/use-task-history";
import { featureText, isMigrationArchive, personRefText, repositoryText, resolvePersonRef, sessionText } from "@/lib/activity-text";
import { formatRelativeTime } from "@/lib/dates";
import {
  commentDelivery,
  commentDeliveryLabels,
  commentHint,
  type CommentDelivery,
  type SessionEntry,
  type TaskSession,
} from "@/lib/session-view";
import {
  priorityColors,
  priorityLabels,
  reviewLabels,
  statusColors,
  statusLabels,
  teamColors,
  teamLabels,
} from "@/lib/task-config";
import type {
  CommentWithAuthor,
  ReviewKind,
  TaskEventType,
  TaskEventWithActor,
  TaskPriority,
  TaskStatus,
} from "@/lib/types";
import { useProject } from "./project-provider";

type TimelineItem = { kind: "event"; data: TaskEventWithActor } | { kind: "comment"; data: CommentWithAuthor };

const EVENT_ICONS: Record<TaskEventType, typeof Plus> = {
  task_created: Plus,
  status_changed: ArrowRight,
  priority_changed: Flag,
  assignee_changed: User,
  reviewer_changed: UserCheck,
  due_date_changed: Calendar,
  title_changed: Pencil,
  description_changed: FileText,
  deploy_note_changed: CloudOff,
  review_changed: ScanEye,
  repository_changed: FolderGit2,
  feature_changed: Layers,
  session_changed: Bot,
  comment_added: Paperclip,
  attachment_added: Paperclip,
  attachment_removed: Trash2,
  task_deleted: Trash2,
};

function Colored({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span aria-hidden className="inline-block size-1.5 rounded-full" style={{ backgroundColor: color }} />
      <span className="font-medium" style={{ color }}>
        {children}
      </span>
    </span>
  );
}

function EventDescription({ event }: { event: TaskEventWithActor }) {
  const { peopleById, repositoryNames, featureNames } = useProject();
  const actor = <span className="font-medium text-foreground">{event.actorName ?? "System"}</span>;
  const meta = (event.metadata ?? null) as Record<string, unknown> | null;
  const sessionNames = new Map(Object.entries(event.sessionNames ?? {}));
  const nameById = new Map([...peopleById].map(([id, person]) => [id, person.name]));
  const personName = (value: unknown) => {
    const ref = resolvePersonRef(value, nameById);
    return ref ? personRefText(ref) : null;
  };

  switch (event.type) {
    case "task_created":
      return <>{actor} created this task</>;
    case "status_changed": {
      const status = event.newValue as TaskStatus;
      return (
        <>
          {actor} moved it to <Colored color={statusColors[status] ?? "#9494A0"}>{statusLabels[status] ?? status}</Colored>
        </>
      );
    }
    case "priority_changed": {
      const priority = event.newValue as TaskPriority;
      return (
        <>
          {actor} set priority to{" "}
          <Colored color={priorityColors[priority] ?? "#9494A0"}>{priorityLabels[priority] ?? priority}</Colored>
        </>
      );
    }
    case "assignee_changed": {
      const name = personName(event.newValue);
      return name ? (
        <>
          {actor} assigned it to <span className="font-medium text-foreground">{name}</span>
        </>
      ) : (
        <>{actor} removed the assignee</>
      );
    }
    case "reviewer_changed": {
      if (isMigrationArchive(event)) {
        const former = personName(event.oldValue);
        return (
          <>
            The reviewer field changed from a team to a person
            {former ? (
              <>
                ; this task was reviewed by <span className="font-medium text-foreground">{former}</span>
              </>
            ) : null}
          </>
        );
      }
      const name = personName(event.newValue);
      return name ? (
        <>
          {actor} set <span className="font-medium text-foreground">{name}</span> as reviewer
        </>
      ) : (
        <>{actor} removed the reviewer</>
      );
    }
    case "due_date_changed": {
      const date = event.newValue as string | null;
      return date ? (
        <>
          {actor} set the due date to <span className="font-medium text-foreground tabular-nums">{date}</span>
        </>
      ) : (
        <>{actor} removed the due date</>
      );
    }
    case "title_changed":
      return <>{actor} renamed the task</>;
    case "description_changed":
      return <>{actor} updated the description</>;
    case "deploy_note_changed": {
      const note = event.newValue as string | null;
      return note ? (
        <>
          {actor} noted why it is not live yet: <span className="font-medium text-foreground">{note}</span>
        </>
      ) : (
        <>{actor} removed the note on why it is not live yet</>
      );
    }
    case "review_changed": {
      const change = event.newValue as { review: ReviewKind; passed: boolean };
      return (
        <>
          {actor} {change.passed ? "passed" : "reopened"} the{" "}
          <span className="font-medium text-foreground">{reviewLabels[change.review]}</span> review
          {change.review === "human" && meta?.via === "agent" ? " through an agent" : null}
          {meta?.clearedByMove ? " by moving the task back to work" : null}
        </>
      );
    }
    case "repository_changed":
      return (
        <>
          {actor} moved this to{" "}
          <span className="font-medium text-foreground">{repositoryText(event.newValue, repositoryNames)}</span>
        </>
      );
    case "feature_changed":
      return (
        <>
          {actor} changed the feature from{" "}
          <span className="font-medium text-foreground">{featureText(event.oldValue, featureNames)}</span> to{" "}
          <span className="font-medium text-foreground">{featureText(event.newValue, featureNames)}</span>
        </>
      );
    case "session_changed":
      return (
        <>
          {actor} changed the session from{" "}
          <span className="font-medium text-foreground">{sessionText(event.oldValue, sessionNames)}</span> to{" "}
          <span className="font-medium text-foreground">{sessionText(event.newValue, sessionNames)}</span>
        </>
      );
    case "attachment_added":
      return (
        <>
          {actor} attached <span className="font-medium text-foreground">{String(meta?.filename ?? "a file")}</span>
        </>
      );
    case "attachment_removed":
      return (
        <>
          {actor} removed <span className="font-medium text-foreground">{String(meta?.filename ?? "a file")}</span>
        </>
      );
    case "task_deleted":
      return <>{actor} deleted this task</>;
    default:
      return <>{actor} made a change</>;
  }
}

function EventRow({ event }: { event: TaskEventWithActor }) {
  const Icon = EVENT_ICONS[event.type] ?? FileText;
  return (
    <li className="relative flex items-start gap-3 py-1.5">
      <span className="relative z-10 flex size-5 shrink-0 items-center justify-center rounded-full bg-popover">
        <Icon aria-hidden className="size-3 text-muted-foreground" />
      </span>
      <p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground">
        <EventDescription event={event} />
      </p>
      <time dateTime={event.createdAt} className="shrink-0 text-[11px] leading-5 text-muted-foreground/70">
        {formatRelativeTime(event.createdAt)}
      </time>
    </li>
  );
}

const DELIVERY_ICONS: Record<CommentDelivery, typeof Plus> = { waiting: Clock, read: CheckCheck, notSent: Ban };

function DeliveryNote({ delivery }: { delivery: CommentDelivery }) {
  const Icon = DELIVERY_ICONS[delivery];
  return (
    <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground">
      <Icon aria-hidden className="size-3 shrink-0" />
      {commentDeliveryLabels[delivery]}
    </p>
  );
}

function CommentRow({ comment, delivery }: { comment: CommentWithAuthor; delivery: CommentDelivery | null }) {
  const createdAt = new Date(comment.createdAt);
  return (
    <li className="relative ml-8 rounded-lg bg-popover p-3">
      <div className="mb-1.5 flex min-w-0 items-center gap-2">
        <UserAvatar name={comment.authorName} size="sm" />
        <span className="truncate text-xs font-medium">{comment.authorName}</span>
        {comment.authorTeam ? (
          <span className="rounded px-1 text-[10px] font-medium" style={{ color: teamColors[comment.authorTeam] }}>
            {teamLabels[comment.authorTeam]}
          </span>
        ) : null}
        <time dateTime={createdAt.toISOString()} className="text-[11px] text-muted-foreground/70">
          {formatRelativeTime(createdAt)}
        </time>
      </div>
      <Markdown className="text-sm leading-relaxed text-muted-foreground">{comment.body}</Markdown>
      {delivery ? <DeliveryNote delivery={delivery} /> : null}
    </li>
  );
}

export function TaskActivity({
  events,
  comments,
  session,
  reading,
}: Pick<TaskHistory, "events" | "comments"> & { session?: SessionEntry; reading: TaskSession | null }) {
  const commentId = useId();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const timeline = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [
      ...events.events.filter((e) => e.type !== "comment_added").map((e) => ({ kind: "event" as const, data: e })),
      ...comments.comments.map((c) => ({ kind: "comment" as const, data: c })),
    ];
    return items.sort((a, b) => new Date(a.data.createdAt).getTime() - new Date(b.data.createdAt).getTime());
  }, [events.events, comments.comments]);

  async function handleComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setSending(true);
    try {
      await comments.addComment(body);
      setDraft("");
      void events.refresh();
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "Could not post the comment");
    } finally {
      setSending(false);
    }
  }

  const loading = events.loading || comments.loading;
  const error = events.error ?? comments.error;

  return (
    <section aria-labelledby={`${commentId}-heading`}>
      <h3 id={`${commentId}-heading`} className="mb-3 text-sm font-medium">
        Activity
      </h3>

      {loading ? (
        <p className="flex items-center gap-2 py-3 text-xs text-muted-foreground" role="status">
          <Loader2 aria-hidden className="size-3 animate-spin motion-reduce:animate-none" />
          Loading activity…
        </p>
      ) : error ? (
        <p role="alert" className="py-3 text-xs text-primary">
          {error}
        </p>
      ) : timeline.length === 0 ? (
        <p className="py-3 text-xs text-muted-foreground">No activity yet.</p>
      ) : (
        <ol className="relative space-y-1">
          <span aria-hidden className="absolute top-3 bottom-3 left-[9px] w-px bg-border" />
          {timeline.map((item) =>
            item.kind === "event" ? (
              <EventRow key={`e-${item.data.id}`} event={item.data} />
            ) : (
              <CommentRow key={`c-${item.data.id}`} comment={item.data} delivery={commentDelivery(item.data, reading)} />
            ),
          )}
        </ol>
      )}

      <form onSubmit={handleComment} className="mt-3 space-y-2">
        <label htmlFor={commentId} className="sr-only">
          Comment
        </label>
        {session ? (
          <p id={`${commentId}-hint`} className="text-xs text-muted-foreground">
            {commentHint(session)}
          </p>
        ) : null}
        <Textarea
          id={commentId}
          aria-describedby={session ? `${commentId}-hint` : undefined}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) event.currentTarget.form?.requestSubmit();
          }}
          placeholder="Write a comment. Markdown works."
          rows={2}
          maxLength={5000}
          disabled={sending}
        />
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={sending || !draft.trim()} className="hover:bg-primary/90">
            {sending ? "Posting…" : "Comment"}
          </Button>
        </div>
      </form>
    </section>
  );
}
