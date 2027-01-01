"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useFocusNext } from "@/hooks/use-focus-next";
import { statusLabels } from "@/lib/task-config";
import type { TaskStatus } from "@/lib/types";

export type AfterAdding = "open" | "another";

export type AddToColumn = (title: string, after: AfterAdding, draft: HTMLElement | null) => Promise<boolean>;

export function ColumnNewTask({ status, onAdd }: { status: TaskStatus; onAdd: AddToColumn }) {
  const id = useId();
  const draftRef = useRef<HTMLDivElement>(null);
  const [drafting, setDrafting] = useState(false);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState<AfterAdding | null>(null);
  const saves = useRef({ last: Promise.resolve(), waiting: 0 });
  const focusNext = useFocusNext();

  useEffect(() => {
    if (drafting && saving === null && draftRef.current?.contains(document.activeElement)) {
      draftRef.current.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [drafting, saving]);

  function add(after: AfterAdding) {
    const trimmed = title.trim();
    if (!trimmed || saving === "open") return;
    setSaving(after);
    if (after === "another") setTitle("");
    saves.current.waiting += 1;
    saves.current.last = saves.current.last.then(async () => {
      const added = await onAdd(trimmed, after, draftRef.current);
      saves.current.waiting -= 1;
      if (saves.current.waiting === 0 || !added) setSaving(null);
      if (added && after === "open") {
        setTitle("");
        setDrafting(false);
      }
      if (!added) {
        setTitle((typedSince) => typedSince || trimmed);
        if (draftRef.current) setDrafting(true);
      }
    });
  }

  function cancel() {
    setTitle("");
    setDrafting(false);
    focusNext(`${id}-button`);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && saving !== "open") cancel();
    if (event.key === "Enter") {
      event.preventDefault();
      add(event.shiftKey ? "another" : "open");
    }
  }

  function handleBlur() {
    if (document.hasFocus() && !title.trim()) setDrafting(false);
  }

  if (!drafting) {
    return (
      <div className="sticky -bottom-1.5 -mx-1 -mb-1.5 bg-background px-1 pt-1.5 pb-1.5">
        <button
          id={`${id}-button`}
          type="button"
          aria-label={`New task in ${statusLabels[status]}`}
          onClick={() => setDrafting(true)}
          className="flex h-8 w-full items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11"
        >
          <Plus aria-hidden className="size-4" />
          New task
        </button>
      </div>
    );
  }

  return (
    <div ref={draftRef} className="mt-2.5 rounded-lg border border-dashed border-foreground/25 bg-card p-2">
      <label htmlFor={`${id}-title`} className="sr-only">
        Task title
      </label>
      <Input
        id={`${id}-title`}
        autoFocus
        autoComplete="off"
        enterKeyHint="done"
        value={title}
        maxLength={500}
        readOnly={saving === "open"}
        aria-describedby={`${id}-hint`}
        placeholder="What needs doing?"
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        className="pointer-coarse:h-11"
      />
      <p id={`${id}-hint`} className="mt-1.5 px-0.5 text-xs text-muted-foreground">
        {saving ? "Adding…" : "Enter to create, Shift+Enter to add another"}
      </p>
    </div>
  );
}
