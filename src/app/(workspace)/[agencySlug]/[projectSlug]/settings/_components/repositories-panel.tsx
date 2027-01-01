"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiFetch } from "@/lib/api-client";
import { projectApi, type ProjectScope } from "@/lib/api-paths";
import { removalText } from "@/lib/repository-view";
import { cn } from "@/lib/utils";

export interface RepositoryRow {
  id: string;
  name: string;
  remote: string | null;
  taskCount: number;
}

interface RepositoryFields {
  name: string;
  remote: string | null;
}

type OpenRow = { kind: "none" } | { kind: "add" } | { kind: "edit"; id: string } | { kind: "remove"; id: string };

const CLOSED: OpenRow = { kind: "none" };

export function RepositoriesPanel({ scope, repositories }: { scope: ProjectScope; repositories: RepositoryRow[] }) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState<OpenRow>(CLOSED);
  const [busy, setBusy] = useState(false);
  const focusNext = useRef<string | null>(null);
  const apiUrl = `${projectApi(scope)}/repositories`;
  const rowUrl = (repositoryId: string) => `${apiUrl}/${encodeURIComponent(repositoryId)}`;
  const empty = repositories.length === 0;
  const addButtonId = `${id}-add`;
  const editButtonId = (repositoryId: string) => `${id}-edit-${repositoryId}`;
  const keepButtonId = (repositoryId: string) => `${id}-keep-${repositoryId}`;

  useEffect(() => {
    if (focusNext.current === null) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  }, [open]);

  function show(next: OpenRow, focusId: string | null = null) {
    focusNext.current = focusId;
    setOpen(next);
  }

  async function send(request: () => Promise<unknown>, done: string, focusId: string) {
    setBusy(true);
    try {
      await request();
      toast.success(done);
      show(CLOSED, focusId);
      startTransition(() => router.refresh());
    } finally {
      setBusy(false);
    }
  }

  const add = (fields: RepositoryFields) =>
    send(() => apiFetch(apiUrl, { json: fields }), `${fields.name} added`, addButtonId);

  const change = (repository: RepositoryRow, fields: RepositoryFields) =>
    send(
      () => apiFetch(rowUrl(repository.id), { method: "PATCH", json: fields }),
      `${fields.name} saved`,
      editButtonId(repository.id),
    );

  const remove = (repository: RepositoryRow) =>
    send(() => apiFetch(rowUrl(repository.id), { method: "DELETE" }), `${repository.name} removed`, addButtonId).catch(
      (failure: unknown) => toast.error(failure instanceof ApiError ? failure.message : "Could not remove the repository"),
    );

  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-4">
      <div className="space-y-1">
        <h2 id={`${id}-heading`} className="text-base font-medium">
          Repositories
        </h2>
        <p className="text-sm text-muted-foreground">
          When a project has more than one codebase, such as an app and a website, add each of them here and give every
          task its repository. The repositories are then listed under the project in the sidebar, on the cards and in the
          board&apos;s filter; removing a repository keeps its tasks and moves them to General, where
          the tasks without a repository are.
        </p>
      </div>

      {!empty ? (
        <ul
          aria-label="Repositories"
          aria-busy={pending}
          className={cn("divide-y divide-border rounded-xl border border-border", pending && "opacity-70")}
        >
          {repositories.map((repository) => (
            <li key={repository.id} className="px-4 py-3">
              {open.kind === "edit" && open.id === repository.id ? (
                <RepositoryForm
                  initial={repository}
                  submitLabel="Save"
                  onSubmit={(fields) => change(repository, fields)}
                  onCancel={() => show(CLOSED, editButtonId(repository.id))}
                />
              ) : open.kind === "remove" && open.id === repository.id ? (
                <div role="group" aria-labelledby={`${id}-remove-${repository.id}`} className="flex flex-wrap items-center gap-2">
                  <p id={`${id}-remove-${repository.id}`} className="min-w-0 flex-1 basis-48 text-sm break-words">
                    {removalText(repository.name, repository.taskCount)}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => void remove(repository)}>
                      {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
                      Remove
                    </Button>
                    <Button
                      id={keepButtonId(repository.id)}
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => show(CLOSED, editButtonId(repository.id))}
                    >
                      Keep
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-sm font-medium break-words">{repository.name}</p>
                    {repository.remote ? (
                      <p className="text-xs break-all text-muted-foreground">{repository.remote}</p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      id={editButtonId(repository.id)}
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground"
                      aria-label={`Edit ${repository.name}`}
                      disabled={busy}
                      onClick={() => show({ kind: "edit", id: repository.id })}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-primary"
                      aria-label={`Remove ${repository.name}`}
                      disabled={busy}
                      onClick={() => show({ kind: "remove", id: repository.id }, keepButtonId(repository.id))}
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
          <RepositoryForm submitLabel="Add repository" onSubmit={add} onCancel={() => show(CLOSED, addButtonId)} />
        </div>
      ) : (
        <div className={cn(empty && "rounded-xl border border-dashed border-border px-6 py-8 text-center")}>
          {empty ? (
            <div className="mb-4 space-y-1">
              <p className="text-sm font-medium">No repositories yet</p>
              <p className="mx-auto max-w-sm text-sm text-muted-foreground">
                All tasks of this project are in one list. Add the first repository to tell them apart.
              </p>
            </div>
          ) : null}
          <Button id={addButtonId} type="button" variant="outline" disabled={busy} onClick={() => show({ kind: "add" })}>
            <Plus aria-hidden data-icon="inline-start" />
            {empty ? "Add the first repository" : "Add a repository"}
          </Button>
        </div>
      )}
    </section>
  );
}

type FieldErrors = { name?: string; remote?: string; form?: string };

function errorsOf(failure: unknown): FieldErrors {
  if (!(failure instanceof ApiError)) return { form: "Could not save the repository" };
  return failure.field === "name" || failure.field === "remote"
    ? { [failure.field]: failure.message }
    : { form: failure.message };
}

function RepositoryForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: RepositoryFields;
  submitLabel: string;
  onSubmit: (fields: RepositoryFields) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [remote, setRemote] = useState(initial?.remote ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const remoteInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (errors.name) nameInput.current?.focus();
    else if (errors.remote) remoteInput.current?.focus();
  }, [errors]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!name.trim()) {
      setErrors({ name: "The repository needs a name" });
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      await onSubmit({ name: name.trim(), remote: remote.trim() || null });
    } catch (failure) {
      setErrors(errorsOf(failure));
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
        <Label htmlFor={`${id}-name`}>Repository name</Label>
        <Input
          ref={nameInput}
          id={`${id}-name`}
          name="repository-name"
          autoFocus
          autoComplete="off"
          required
          maxLength={60}
          placeholder="iOS app"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${id}-name-error` : undefined}
        />
        <FieldError id={`${id}-name-error`} message={errors.name} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-remote`}>Git remote (optional)</Label>
        <Input
          ref={remoteInput}
          id={`${id}-remote`}
          name="repository-remote"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={500}
          placeholder="git@github.com:org/repo.git"
          value={remote}
          onChange={(event) => setRemote(event.target.value)}
          aria-invalid={errors.remote ? true : undefined}
          aria-describedby={errors.remote ? `${id}-remote-error ${id}-remote-hint` : `${id}-remote-hint`}
          className="font-mono"
        />
        <FieldError id={`${id}-remote-error`} message={errors.remote} />
        <p id={`${id}-remote-hint`} className="text-xs text-muted-foreground">
          What <code className="font-mono text-foreground">git remote get-url origin</code> prints. It lets an AI agent find
          the repository that it works in.
        </p>
      </div>
      {errors.form ? (
        <p role="alert" className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
          {errors.form}
        </p>
      ) : null}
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

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} role="alert" className="text-xs text-primary">
      {message}
    </p>
  ) : null;
}
