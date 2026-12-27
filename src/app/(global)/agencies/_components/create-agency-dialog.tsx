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
import { ApiError, apiFetch } from "@/lib/api-client";
import { createAgencySchema } from "@/lib/schemas/agency";
import { slugify } from "@/lib/slugs";
import type { Agency } from "@/lib/types";

export function CreateAgencyDialog({ siteHost, defaultOpen = false }: { siteHost: string; defaultOpen?: boolean }) {
  const router = useRouter();
  const id = useId();
  const slugRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(defaultOpen);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next && defaultOpen) router.replace("/agencies");
  }

  function handleName(value: string) {
    setName(value);
    if (!slugTouched) setSlug(slugify(value));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = createAgencySchema.safeParse({ name: name.trim(), slug });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      slugRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { agency } = await apiFetch<{ agency: Agency }>("/api/agencies", { json: parsed.data });
      toast.success(`${agency.name} created`);
      router.push(`/${agency.slug}`);
    } catch (failure) {
      setSubmitting(false);
      setError(failure instanceof ApiError ? failure.message : "Could not create the agency");
      slugRef.current?.focus();
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button />}>
        <Plus aria-hidden data-icon="inline-start" />
        Create agency
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <DialogHeader>
            <DialogTitle>Create an agency</DialogTitle>
            <DialogDescription>You become its owner and can add projects and people.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`${id}-name`}>Name</Label>
              <Input
                id={`${id}-name`}
                name="name"
                autoComplete="organization"
                required
                maxLength={100}
                value={name}
                onChange={(event) => handleName(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-slug`}>Address</Label>
              <div className="flex items-center gap-1.5">
                <span className="max-w-[60%] shrink-0 truncate text-sm text-muted-foreground">{siteHost}/</span>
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
                Lowercase letters, numbers and hyphens. It cannot be changed later.
              </p>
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
                "Create agency"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
