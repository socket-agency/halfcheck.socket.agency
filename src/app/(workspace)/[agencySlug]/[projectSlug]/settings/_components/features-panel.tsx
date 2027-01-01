"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { ConfirmRow, DIMMED_WHILE_BUSY } from "@/components/confirm-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFocusNext } from "@/hooks/use-focus-next";
import { ApiError, apiFetch } from "@/lib/api-client";
import { projectApi, type ProjectScope } from "@/lib/api-paths";
import { featureRemovalText, openFirst } from "@/lib/feature-view";
import type { Feature } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface FeatureRow {
  id: string;
  name: string;
  finished: boolean;
  taskCount: number;
}

type OpenRow = { kind: "none" } | { kind: "add" } | { kind: "rename"; id: string } | { kind: "remove"; id: string };

const CLOSED: OpenRow = { kind: "none" };

const withAnswer = (row: FeatureRow, { name, finishedAt }: Feature): FeatureRow => ({ ...row, name, finished: finishedAt !== null });

export function FeaturesPanel({ scope, features }: { scope: ProjectScope; features: FeatureRow[] }) {
  const id = useId();
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [rendered, setRendered] = useState(features);
  const [rows, setRows] = useState(features);
  const [open, setOpen] = useState<OpenRow>(CLOSED);
  const [busy, setBusy] = useState(false);
  const focusNext = useFocusNext();
  const apiUrl = `${projectApi(scope)}/features`;
  const rowUrl = (featureId: string) => `${apiUrl}/${encodeURIComponent(featureId)}`;
  const empty = rows.length === 0;
  const addButtonId = `${id}-add`;
  const renameButtonId = (featureId: string) => `${id}-rename-${featureId}`;
  const finishButtonId = (featureId: string) => `${id}-finish-${featureId}`;
  const removeButtonId = (featureId: string) => `${id}-remove-${featureId}`;

  const serverListIsLatest = !busy && !refreshing;
  if (serverListIsLatest && rendered !== features) {
    setRendered(features);
    setRows(features);
  }

  function show(next: OpenRow, focusId?: string) {
    if (focusId) focusNext(focusId);
    setOpen(next);
  }

  function keepFocusWhileRowsMove() {
    const focused = document.activeElement?.id;
    if (focused) focusNext(focused);
  }

  async function send<T>(
    request: () => Promise<T>,
    applied: (current: FeatureRow[], answer: T) => FeatureRow[],
    done: string,
    settle: () => void,
  ) {
    setBusy(true);
    try {
      const answer = await request();
      setRows((current) => applied(current, answer));
      toast.success(done);
      settle();
      startTransition(() => router.refresh());
    } finally {
      setBusy(false);
    }
  }

  const replaceRow = (current: FeatureRow[], { feature }: { feature: Feature }) =>
    current.map((row) => (row.id === feature.id ? withAnswer(row, feature) : row));

  const showFailure = (fallback: string) => (failure: unknown) =>
    toast.error(failure instanceof ApiError ? failure.message : fallback);

  const add = (name: string) =>
    send(
      () => apiFetch<{ feature: Feature }>(apiUrl, { json: { name } }),
      (current, { feature }) => [...current, withAnswer({ id: feature.id, name, finished: false, taskCount: 0 }, feature)],
      `${name} added`,
      () => show(CLOSED, addButtonId),
    );

  const rename = (row: FeatureRow, name: string) =>
    send(
      () => apiFetch<{ feature: Feature }>(rowUrl(row.id), { method: "PATCH", json: { name } }),
      replaceRow,
      `${name} saved`,
      () => show(CLOSED, renameButtonId(row.id)),
    );

  const setFinished = (row: FeatureRow, finished: boolean) =>
    send(
      () => apiFetch<{ feature: Feature }>(rowUrl(row.id), { method: "PATCH", json: { finished } }),
      replaceRow,
      finished ? `${row.name} marked finished` : `${row.name} reopened`,
      keepFocusWhileRowsMove,
    ).catch(showFailure("Could not change the feature"));

  const remove = (row: FeatureRow) =>
    send(
      () => apiFetch(rowUrl(row.id), { method: "DELETE" }),
      (current) => current.filter((candidate) => candidate.id !== row.id),
      `${row.name} removed`,
      () => show(CLOSED, addButtonId),
    ).catch(showFailure("Could not remove the feature"));

  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-4">
      <div className="space-y-1">
        <h2 id={`${id}-heading`} className="text-base font-medium">
          Features
        </h2>
        <p className="text-sm text-muted-foreground">
          A feature groups the tasks of one piece of work, such as a new checkout, even when they are in different
          repositories. Choose it in a task; the cards then show its name. Mark a feature finished when its work is
          done: it is then hidden from the board&apos;s &quot;By feature&quot; view and from the pickers, but it keeps
          its tasks, and you can reopen it. Removing a feature keeps its tasks and moves them to No feature.
        </p>
      </div>

      {!empty ? (
        <ul aria-label="Features" aria-busy={busy} className="divide-y divide-border rounded-xl border border-border">
          {openFirst(rows).map((row) => (
            <li key={row.id} className="px-4 py-3">
              {open.kind === "rename" && open.id === row.id ? (
                <FeatureForm
                  initialName={row.name}
                  submitLabel="Save"
                  onSubmit={(name) => rename(row, name)}
                  onCancel={() => show(CLOSED, renameButtonId(row.id))}
                />
              ) : open.kind === "remove" && open.id === row.id ? (
                <ConfirmRow
                  question={featureRemovalText(row.name, row.taskCount)}
                  confirmLabel="Remove"
                  busy={busy}
                  questionClassName="min-w-0 flex-1 basis-48 break-words"
                  onConfirm={() => void remove(row)}
                  onKeep={() => show(CLOSED, removeButtonId(row.id))}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-x-2 gap-y-1">
                    <p className={cn("min-w-0 text-sm font-medium break-words", row.finished && "text-muted-foreground")}>{row.name}</p>
                    {row.finished ? (
                      <span className="rounded bg-accent px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">Finished</span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      id={finishButtonId(row.id)}
                      size="sm"
                      variant="ghost"
                      className={cn("text-muted-foreground pointer-coarse:h-11", DIMMED_WHILE_BUSY)}
                      aria-label={row.finished ? `Reopen: ${row.name}` : `Mark finished: ${row.name}`}
                      focusableWhenDisabled
                      disabled={busy}
                      onClick={() => void setFinished(row, !row.finished)}
                    >
                      {row.finished ? "Reopen" : "Mark finished"}
                    </Button>
                    <Button
                      id={renameButtonId(row.id)}
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground pointer-coarse:h-11"
                      aria-label={`Rename ${row.name}`}
                      disabled={busy}
                      onClick={() => show({ kind: "rename", id: row.id })}
                    >
                      Rename
                    </Button>
                    <Button
                      id={removeButtonId(row.id)}
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground pointer-coarse:h-11 hover:text-primary"
                      aria-label={`Remove ${row.name}`}
                      disabled={busy}
                      onClick={() => show({ kind: "remove", id: row.id })}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {open.kind === "add" ? (
        <div className="rounded-xl border border-border p-4">
          <FeatureForm submitLabel="Add feature" onSubmit={add} onCancel={() => show(CLOSED, addButtonId)} />
        </div>
      ) : (
        <div className={cn(empty && "rounded-xl border border-dashed border-border px-6 py-8 text-center")}>
          {empty ? (
            <div className="mb-4 space-y-1">
              <p className="text-sm font-medium">No features yet</p>
              <p className="mx-auto max-w-sm text-sm text-muted-foreground">
                Add the first feature to see which tasks belong together.
              </p>
            </div>
          ) : null}
          <Button id={addButtonId} type="button" variant="outline" disabled={busy} onClick={() => show({ kind: "add" })}>
            <Plus aria-hidden data-icon="inline-start" />
            {empty ? "Add the first feature" : "Add a feature"}
          </Button>
        </div>
      )}
    </section>
  );
}

function FeatureForm({
  initialName = "",
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initialName?: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<{ message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (error) nameInput.current?.focus();
  }, [error]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!name.trim()) {
      setError({ message: "The feature needs a name" });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit(name.trim());
    } catch (failure) {
      setError({ message: failure instanceof ApiError ? failure.message : "Could not save the feature" });
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !saving) onCancel();
      }}
      noValidate
      className="space-y-4"
    >
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Feature name</Label>
        <Input
          ref={nameInput}
          id={`${id}-name`}
          name="feature-name"
          autoFocus
          autoComplete="off"
          required
          maxLength={60}
          placeholder="New checkout"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-name-error` : undefined}
        />
        {error ? (
          <p id={`${id}-name-error`} role="alert" className="text-xs text-primary">
            {error.message}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={saving} className="hover:bg-primary/90">
          {saving ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {submitLabel}
        </Button>
        <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
