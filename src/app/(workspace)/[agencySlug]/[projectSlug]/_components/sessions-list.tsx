"use client";

import { useId } from "react";
import { Loader2 } from "lucide-react";
import { RefreshError } from "@/components/refresh-error";
import { SessionDot } from "@/components/session-tag";
import { Button } from "@/components/ui/button";
import { useSessionState } from "@/hooks/use-session-state";
import { sessionStateLabels, taskCountText, waitingText, type SessionListItem } from "@/lib/session-view";
import { CopyResumeCommand } from "./session-row";

interface SessionActions {
  selectedIds: readonly string[];
  onSelect: (sessionId: string) => void;
}

function SessionItem({ session, actions }: { session: SessionListItem; actions: SessionActions }) {
  const state = useSessionState(session);
  const waiting = waitingText(session.waitingCount);
  return (
    <li className="space-y-1.5 px-3 py-2.5">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={actions.selectedIds.includes(session.id)}
          onClick={() => actions.onSelect(session.id)}
          className="-ml-2.5 min-w-0 shrink text-sm aria-pressed:bg-accent pointer-coarse:h-11"
        >
          <span className="truncate">
            <span className="sr-only">Show the tasks of </span>
            {session.name}
          </span>
        </Button>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          <SessionDot state={state} />
          {sessionStateLabels[state]}
        </span>
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
        <span>{taskCountText(session.taskCount)}</span>
        <span>Started by {session.startedBy.name}</span>
        {waiting ? <span className="font-medium text-foreground">{waiting}</span> : null}
      </p>
      {session.resumeCommand ? (
        <div className="flex flex-wrap items-center gap-2">
          <CopyResumeCommand command={session.resumeCommand} sessionName={session.name} />
        </div>
      ) : null}
    </li>
  );
}

const LIST_CLASSES = "divide-y divide-border rounded-lg border border-border";

export function SessionsList({
  sessions,
  loading,
  error,
  onRetry,
  ...actions
}: {
  sessions: readonly SessionListItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
} & SessionActions) {
  const id = useId();
  const open = sessions.filter(({ endedAt }) => endedAt === null);
  const ended = sessions.filter(({ endedAt }) => endedAt !== null);
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        A session is one run of Claude Code that works on tasks of this project. A comment that you write on a task goes
        to the session of that task. Idle means that there was no sign of life for two hours: the session may have
        stopped, and its resume command starts it again. Choose a session to see only its tasks on the board.
      </p>
      {error ? <RefreshError error={error} onRetry={onRetry} className="rounded-lg px-3 py-2" /> : null}
      {loading ? (
        <p role="status" className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
          <Loader2 aria-hidden className="size-3 animate-spin motion-reduce:animate-none" />
          Loading sessions…
        </p>
      ) : null}
      {!loading && !error && sessions.length === 0 ? <p className="py-2 text-xs text-muted-foreground">No sessions yet.</p> : null}
      {open.length > 0 ? (
        <ul aria-label="Running and idle sessions" className={LIST_CLASSES}>
          {open.map((session) => (
            <SessionItem key={session.id} session={session} actions={actions} />
          ))}
        </ul>
      ) : null}
      {ended.length > 0 ? (
        <section aria-labelledby={`${id}-ended`} className="space-y-1.5">
          <h3 id={`${id}-ended`} className="text-xs font-medium text-muted-foreground">
            Ended sessions
          </h3>
          <ul aria-labelledby={`${id}-ended`} className={LIST_CLASSES}>
            {ended.map((session) => (
              <SessionItem key={session.id} session={session} actions={actions} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
