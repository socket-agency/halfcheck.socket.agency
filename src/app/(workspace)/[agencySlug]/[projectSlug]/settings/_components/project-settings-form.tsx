"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, apiFetch } from "@/lib/api-client";
import type { ProjectStatus } from "@/lib/types";

interface ProjectFields {
  slug: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
}

export function ProjectSettingsForm({
  agencySlug,
  project,
  canDelete,
}: {
  agencySlug: string;
  project: ProjectFields;
  canDelete: boolean;
}) {
  const id = useId();
  const router = useRouter();
  const apiUrl = `/api/${encodeURIComponent(agencySlug)}/projects/${encodeURIComponent(project.slug)}`;
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState("");
  const [deleting, setDeleting] = useState(false);

  const dirty = name.trim() !== project.name || (description.trim() || null) !== project.description;
  const archived = project.status === "archived";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("The project needs a name.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch(apiUrl, {
        method: "PATCH",
        json: {
          ...(trimmed !== project.name ? { name: trimmed } : {}),
          ...((description.trim() || null) !== project.description ? { description: description.trim() || null } : {}),
        },
      });
      toast.success("Project saved");
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchived() {
    setToggling(true);
    try {
      await apiFetch(apiUrl, { method: "PATCH", json: { status: archived ? "active" : "archived" } });
      toast.success(archived ? "Project restored" : "Project archived");
      router.refresh();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Could not change the project");
    } finally {
      setToggling(false);
    }
  }

  async function handleDelete(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirmSlug !== project.slug) return;
    setDeleting(true);
    try {
      await apiFetch(apiUrl, { method: "DELETE" });
      toast.success(`${project.name} deleted`);
      router.push(`/${agencySlug}`);
      router.refresh();
    } catch (failure) {
      setDeleting(false);
      toast.error(failure instanceof ApiError ? failure.message : "Could not delete the project");
    }
  }

  return (
    <div className="space-y-10">
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input id={`${id}-name`} autoComplete="off" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-description`}>Description</Label>
          <Textarea
            id={`${id}-description`}
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Optional. What this project is about."
          />
        </div>
        {error ? (
          <p role="alert" className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={saving || !dirty} className="hover:bg-primary/90">
          {saving ? (
            <>
              <Loader2 className="animate-spin" aria-hidden />
              Saving…
            </>
          ) : (
            "Save changes"
          )}
        </Button>
      </form>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border p-4">
        <div className="space-y-1">
          <h2 className="text-sm font-medium">{archived ? "Archived" : "Archive"}</h2>
          <p className="text-xs text-muted-foreground">
            {archived
              ? "The board is read-only in the sidebar's archived list. Restore it to keep working."
              : "Hides the project from the main list without deleting anything."}
          </p>
        </div>
        <Button type="button" variant="outline" disabled={toggling} onClick={() => void toggleArchived()}>
          {toggling ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {archived ? "Restore project" : "Archive project"}
        </Button>
      </section>

      {canDelete ? (
        <form onSubmit={handleDelete} className="space-y-4 rounded-xl border border-primary/30 p-4">
          <div className="space-y-1">
            <h2 className="text-sm font-medium text-primary">Delete project</h2>
            <p className="text-xs text-muted-foreground">
              Removes the board, every task, comment and attachment in it. This cannot be undone.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-confirm`}>
              Type <span className="font-mono">{project.slug}</span> to confirm
            </Label>
            <Input
              id={`${id}-confirm`}
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              value={confirmSlug}
              onChange={(event) => setConfirmSlug(event.target.value)}
              className="max-w-xs font-mono"
            />
          </div>
          <Button type="submit" variant="destructive" disabled={deleting || confirmSlug !== project.slug}>
            {deleting ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Delete this project
          </Button>
        </form>
      ) : null}
    </div>
  );
}
