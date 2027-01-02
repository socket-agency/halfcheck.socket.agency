"use client";

import { Bot } from "lucide-react";
import { useSessionState } from "@/hooks/use-session-state";
import { sessionStateLabels, type SessionEntry, type SessionState } from "@/lib/session-view";
import { cn } from "@/lib/utils";

const DOT_LOOKS: Record<SessionState, string> = {
  running: "bg-[#34D399]",
  idle: "border border-muted-foreground",
  ended: "bg-muted-foreground/40",
};

export function SessionDot({ state }: { state: SessionState }) {
  return <span aria-hidden data-session-dot="" className={cn("size-1.5 shrink-0 rounded-full", DOT_LOOKS[state])} />;
}

export function SessionStateText({ session }: { session: SessionEntry }) {
  const state = useSessionState(session);
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs font-normal text-muted-foreground">
      <SessionDot state={state} />
      {sessionStateLabels[state]}
    </span>
  );
}

export function SessionLaneName({ entry, sessions }: { entry: Pick<SessionEntry, "id" | "name">; sessions: readonly SessionEntry[] }) {
  const session = sessions.find(({ id }) => id === entry.id);
  return (
    <>
      <span className={cn("truncate", !session && "text-muted-foreground")}>{entry.name}</span>{" "}
      {session ? <SessionStateText session={session} /> : null}
    </>
  );
}

export function SessionTag({ session, className }: { session: SessionEntry; className?: string }) {
  const state = useSessionState(session);
  return (
    <span className={cn("inline-flex max-w-full min-w-0 items-center gap-1 text-[11px] leading-4 text-muted-foreground", className)}>
      <Bot aria-hidden className="size-3 shrink-0" />
      <span className="truncate">{session.name}</span>
      <SessionDot state={state} />
      <span className="sr-only">Session {sessionStateLabels[state].toLowerCase()}</span>
    </span>
  );
}
