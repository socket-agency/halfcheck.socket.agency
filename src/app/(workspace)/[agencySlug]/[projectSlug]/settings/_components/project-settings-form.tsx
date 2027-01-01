"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, apiFetch } from "@/lib/api-client";
import { projectSlugSchema } from "@/lib/schemas/slug";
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
  children,
}: {
  agencySlug: string;
  project: ProjectFields;
  canDelete: boolean;
  children?: React.ReactNode;
}) {
  const id = useId();
  const router = useRouter();
  const apiUrl = `/api/${encodeURIComponent(agencySlug)}/projects/${encodeURIComponent(project.slug)}`;
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? "");
  const [slug, setSlug] = useState(project.slug);
  const [confirmingAddress, setConfirmingAddress] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState("");
  const [deleting, setDeleting] = useState(false);

  const addressChanged = slug !== project.slug;
  const dirty = name.trim() !== project.name || (description.trim() || null) !== project.description || addressChanged;
  const archived = project.status === "archived";
  const oldAddress = `/${agencySlug}/${project.slug}`;
  const newAddress = `/${agencySlug}/${slug}`;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError("The project needs a name.");
      return;
    }
    if (addressChanged) {
      const checked = projectSlugSchema.safeParse(slug);
      if (!checked.success) {
        setError(checked.error.issues[0].message);
        return;
      }
      setError(null);
      setConfirmingAddress(true);
      return;
    }
    void save();
  }

  async function save() {
    const trimmed = name.trim();
    setSaving(true);
    setError(null);
    try {
      await apiFetch(apiUrl, {
        method: "PATCH",
        json: {
          ...(trimmed !== project.name ? { name: trimmed } : {}),
          ...((description.trim() || null) !== project.description ? { description: description.trim() || null } : {}),
          ...(addressChanged ? { slug } : {}),
        },
      });
      toast.success(addressChanged ? `Project saved. It now lives at ${newAddress}` : "Project saved");
      if (addressChanged) router.replace(`${newAddress}/settings`);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not save");
    } finally {
      setSaving(false);
      setConfirmingAddress(false);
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
          <Label htmlFor={`${id}-slug`}>Address</Label>
          <div className="flex items-center gap-1.5">
            <span className="max-w-[50%] shrink-0 truncate text-sm text-muted-foreground">/{agencySlug}/</span>
            <Input
              id={`${id}-slug`}
              name="slug"
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              required
              maxLength={40}
              value={slug}
              onChange={(event) => setSlug(event.target.value.toLowerCase())}
              aria-describedby={`${id}-slug-hint`}
              className="font-mono"
            />
          </div>
          <p id={`${id}-slug-hint`} className={addressChanged ? "text-xs text-primary" : "text-xs text-muted-foreground"}>
            {addressChanged
              ? `This moves the project from ${oldAddress}. Old links will lead to the new address, and you will be asked to confirm.`
              : "Lowercase letters, numbers and hyphens. Changing it moves the project; old links keep working."}
          </p>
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

      <AlertDialog open={confirmingAddress} onOpenChange={(open) => (saving ? undefined : setConfirmingAddress(open))}>
        <DialogContent showCloseButton={false} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change this project&apos;s address?</DialogTitle>
            <DialogDescription>
              The project moves from <span className="font-mono text-foreground">{oldAddress}</span> to{" "}
              <span className="font-mono text-foreground">{newAddress}</span>.
            </DialogDescription>
          </DialogHeader>
          <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Links, bookmarks and API or MCP calls that use the old address keep working and lead to the new address.</li>
            <li>
              <span className="font-mono">{oldAddress}</span> stays reserved for this project, so no other project can use it.
            </li>
            <li>Everything that you share from now on carries the new address. Tell people who type the address by hand.</li>
          </ul>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setConfirmingAddress(false)}>
              Keep the address
            </Button>
            <Button type="button" disabled={saving} onClick={() => void save()} className="hover:bg-primary/90">
              {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Change the address
            </Button>
          </DialogFooter>
        </DialogContent>
      </AlertDialog>

      {children}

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
