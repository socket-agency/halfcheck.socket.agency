"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, apiFetch } from "@/lib/api-client";
import { createProjectSchema } from "@/lib/schemas/project";
import { slugify } from "@/lib/slugs";
import type { Project } from "@/lib/types";
import { useWorkspace } from "./workspace-provider";

export function CreateProjectDialog({
  trigger,
  children,
}: {
  /** The element that opens the dialog, with `children` as its content; defaults to a primary button. */
  trigger?: React.ReactElement;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const { agency } = useWorkspace();
  const id = useId();
  const slugRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setName("");
    setSlug("");
    setSlugTouched(false);
    setDescription("");
    setError(null);
    setSubmitting(false);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  function handleName(value: string) {
    setName(value);
    if (!slugTouched) setSlug(slugify(value));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = createProjectSchema.safeParse({
      name: name.trim(),
      slug,
      description: description.trim() || null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      slugRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { project } = await apiFetch<{ project: Project }>(`/api/${agency.slug}/projects`, {
        json: parsed.data,
      });
      toast.success(`${project.name} created`);
      setOpen(false);
      reset();
      router.push(`/${agency.slug}/${project.slug}`);
      router.refresh();
    } catch (failure) {
      setSubmitting(false);
      setError(failure instanceof ApiError ? failure.message : "Could not create the project");
      slugRef.current?.focus();
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <ProjectDialogTrigger trigger={trigger}>{children}</ProjectDialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>A board for one client or piece of work. You become its manager.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`${id}-name`}>Name</Label>
              <Input
                id={`${id}-name`}
                name="name"
                autoComplete="off"
                required
                maxLength={100}
                value={name}
                onChange={(event) => handleName(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-slug`}>Address</Label>
              <div className="flex items-center gap-1.5">
                <span className="shrink-0 truncate text-sm text-muted-foreground">/{agency.slug}/</span>
                <Input
                  ref={slugRef}
                  id={`${id}-slug`}
                  name="slug"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  required
                  maxLength={40}
                  value={slug}
                  onChange={(event) => {
                    setSlugTouched(true);
                    setSlug(event.target.value.toLowerCase());
                  }}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={`${id}-slug-hint${error ? ` ${id}-error` : ""}`}
                  className="font-mono"
                />
              </div>
              <p id={`${id}-slug-hint`} className="text-xs text-muted-foreground">
                Lowercase letters, numbers and hyphens. It can be changed later in the project&apos;s settings.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-description`}>Description</Label>
              <Textarea
                id={`${id}-description`}
                name="description"
                rows={3}
                maxLength={2000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Optional. What this project is about."
              />
            </div>
          </div>

          {error ? (
            <p id={`${id}-error`} role="alert" className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="hover:bg-primary/90">
              {submitting ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden />
                  Creating…
                </>
              ) : (
                "Create project"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ProjectDialogTrigger({ trigger, children }: { trigger?: React.ReactElement; children?: React.ReactNode }) {
  if (trigger) return <DialogTrigger render={trigger}>{children}</DialogTrigger>;
  return (
    <DialogTrigger render={<Button />}>
      <Plus aria-hidden data-icon="inline-start" />
      New project
    </DialogTrigger>
  );
}
