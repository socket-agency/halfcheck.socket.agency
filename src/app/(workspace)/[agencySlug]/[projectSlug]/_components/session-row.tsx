"use client";

import { useState } from "react";
import { Bot, Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { SessionDot } from "@/components/session-tag";
import { Button } from "@/components/ui/button";
import { useSessionState } from "@/hooks/use-session-state";
import { sessionStateLabels, type SessionEntry } from "@/lib/session-view";

const COPIED_FOR_MS = 2000;

export function CopyResumeCommand({ command, sessionName }: { command: string; sessionName?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      toast.success("Copied");
      window.setTimeout(() => setCopied(false), COPIED_FOR_MS);
    } catch {
      toast.error("Could not copy the command");
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={() => void copy()} className="pointer-coarse:h-11">
      {copied ? <Check aria-hidden data-icon="inline-start" /> : <Copy aria-hidden data-icon="inline-start" />}
      Copy resume command
      {sessionName ? <span className="sr-only"> of {sessionName}</span> : null}
    </Button>
  );
}

export function SessionRow({ session }: { session: SessionEntry }) {
  const state = useSessionState(session);
  return (
    <div className="flex max-w-full min-w-0 flex-col gap-1">
      <span className="text-[11px] font-medium text-muted-foreground">Session</span>
      <div className="flex min-h-7 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="flex min-w-0 items-center gap-1.5">
          <Bot aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{session.name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          <SessionDot state={state} />
          {sessionStateLabels[state]}
        </span>
        {session.resumeCommand ? <CopyResumeCommand command={session.resumeCommand} /> : null}
      </div>
    </div>
  );
}
