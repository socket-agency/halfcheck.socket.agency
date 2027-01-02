"use client";

import { useId, useState } from "react";
import { Check, Copy, KeyRound, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { ConfirmRow } from "@/components/confirm-row";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFocusNext } from "@/hooks/use-focus-next";
import { ApiError, apiFetch } from "@/lib/api-client";
import { PRODUCT_ID } from "@/lib/brand";
import type { PublicApiKey } from "@/lib/data/api-keys";
import { formatDate, formatRelativeTime } from "@/lib/dates";

const EXPIRY_OPTIONS = [
  { value: "never", label: "Never", days: null },
  { value: "30", label: "In 30 days", days: 30 },
  { value: "90", label: "In 90 days", days: 90 },
  { value: "365", label: "In a year", days: 365 },
] as const;

type ExpiryValue = (typeof EXPIRY_OPTIONS)[number]["value"];

function expiresAtFor(value: ExpiryValue, now = new Date()): string | undefined {
  const option = EXPIRY_OPTIONS.find((candidate) => candidate.value === value);
  if (!option?.days) return undefined;
  return new Date(now.getTime() + option.days * 24 * 60 * 60 * 1000).toISOString();
}

function isExpired(key: PublicApiKey, now = new Date()): boolean {
  return key.expiresAt !== null && new Date(key.expiresAt).getTime() < now.getTime();
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("Copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy. Select the text and copy it by hand.");
    }
  }
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => void copy()} aria-label={label}>
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

export function ApiKeysPanel({
  agencySlug,
  initialKeys,
  mcpUrl,
  showsSessions,
}: {
  agencySlug: string;
  initialKeys: PublicApiKey[];
  mcpUrl: string;
  showsSessions: boolean;
}) {
  const id = useId();
  const newKeyButtonId = `${id}-new`;
  const revokeButtonId = (keyId: string) => `${id}-revoke-${keyId}`;
  const focusNext = useFocusNext();
  const [keys, setKeys] = useState(initialKeys);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  async function revoke(key: PublicApiKey) {
    setBusyId(key.id);
    try {
      await apiFetch(`/api/${encodeURIComponent(agencySlug)}/api-keys/${encodeURIComponent(key.id)}`, { method: "DELETE" });
      setKeys((current) => current.filter((candidate) => candidate.id !== key.id));
      setConfirmingId(null);
      focusNext(newKeyButtonId);
      toast.success(`${key.name} revoked`);
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Could not revoke the key");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">API keys</h1>
          <p className="text-sm text-muted-foreground">
            Keys let tools act as you in this agency, with exactly your access. Each one is shown once.
          </p>
        </div>
        <CreateKeyDialog triggerId={newKeyButtonId} agencySlug={agencySlug} onCreated={(key) => setKeys((current) => [key, ...current])} />
      </div>

      {keys.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <KeyRound aria-hidden className="mx-auto size-6 text-muted-foreground" strokeWidth={1.5} />
          <p className="mt-3 text-base font-medium">No keys yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Create one to connect an assistant or a script to this agency.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {keys.map((key) => {
            const expired = isExpired(key);
            const busy = busyId === key.id;
            return (
              <li key={key.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{key.name}</span>
                    {expired ? (
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">Expired</span>
                    ) : null}
                  </p>
                  <p className="truncate font-mono text-xs text-muted-foreground">{key.keyPrefix}…</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Created {formatDate(key.createdAt)}.{" "}
                    {key.lastUsedAt ? `Last used ${formatRelativeTime(key.lastUsedAt)}.` : "Never used."}{" "}
                    {key.expiresAt ? `${expired ? "Expired" : "Expires"} ${formatDate(key.expiresAt)}.` : ""}
                  </p>
                </div>
                {confirmingId === key.id ? (
                  <ConfirmRow
                    question={`Revoke ${key.name}?`}
                    confirmLabel="Revoke"
                    busy={busy}
                    onConfirm={() => void revoke(key)}
                    onKeep={() => {
                      setConfirmingId(null);
                      focusNext(revokeButtonId(key.id));
                    }}
                  />
                ) : (
                  <Button
                    id={revokeButtonId(key.id)}
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-primary"
                    disabled={busy}
                    onClick={() => setConfirmingId(key.id)}
                  >
                    Revoke
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="text-sm font-medium">Connecting an assistant</h2>
        <p className="text-sm text-muted-foreground">
          Point an MCP client at the endpoint below and send the key as a bearer token. It sees the projects you see.
        </p>
        <pre translate="no" className="overflow-x-auto rounded-lg bg-background p-3 font-mono text-xs leading-relaxed">
          {`{
  "mcpServers": {
    "${PRODUCT_ID}": {
      "url": "${mcpUrl}",
      "headers": { "Authorization": "Bearer <your key>" }
    }
  }
}`}
        </pre>
      </section>

      {showsSessions ? (
        <section className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm font-medium">Comments in a Claude Code session</h2>
          <p className="text-sm text-muted-foreground">
            A Claude Code session can record itself on the board and get the comments that your team writes on its tasks.
            This needs two small programs on your computer. The file{" "}
            <code translate="no" className="font-mono text-xs break-words">
              agent/claude-code/README.md
            </code>{" "}
            in the Halfcheck repository says how to install them.
          </p>
        </section>
      ) : null}
    </div>
  );
}

function CreateKeyDialog({
  triggerId,
  agencySlug,
  onCreated,
}: {
  triggerId: string;
  agencySlug: string;
  onCreated: (key: PublicApiKey) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState<ExpiryValue>("never");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [secret, setSecret] = useState<{ name: string; raw: string } | null>(null);

  function reset() {
    setName("");
    setExpiry("never");
    setError(null);
    setSubmitting(false);
    setSecret(null);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Give the key a name so you can tell it apart later.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { key, secret: raw } = await apiFetch<{ key: PublicApiKey; secret: string }>(
        `/api/${encodeURIComponent(agencySlug)}/api-keys`,
        { json: { name: trimmed, expiresAt: expiresAtFor(expiry) } },
      );
      onCreated(key);
      setSecret({ name: key.name, raw });
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not create the key");
    } finally {
      setSubmitting(false);
    }
  }

  const expiryLabel = (value: string | null) => EXPIRY_OPTIONS.find((option) => option.value === value)?.label ?? "Never";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger id={triggerId} render={<Button />}>
        <Plus aria-hidden data-icon="inline-start" />
        New key
      </DialogTrigger>
      <DialogContent>
        {secret ? (
          <div className="space-y-5">
            <DialogHeader>
              <DialogTitle>Copy your new key</DialogTitle>
              <DialogDescription>
                This is the only time {secret.name} is shown. Store it somewhere safe before closing.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor={`${id}-secret`}>Key</Label>
              <div className="flex items-center gap-2">
                <Input id={`${id}-secret`} readOnly value={secret.raw} className="font-mono text-xs" onFocus={(event) => event.target.select()} />
                <CopyButton value={secret.raw} label={`Copy the key ${secret.name}`} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={() => handleOpenChange(false)} className="hover:bg-primary/90">
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <DialogHeader>
              <DialogTitle>New API key</DialogTitle>
              <DialogDescription>The key acts as you, in this agency only.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor={`${id}-name`}>Name</Label>
                <Input
                  id={`${id}-name`}
                  autoComplete="off"
                  required
                  maxLength={100}
                  placeholder="Claude on my laptop"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${id}-error` : undefined}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${id}-expiry`}>Expires</Label>
                <Select value={expiry} onValueChange={(next) => next && setExpiry(next as ExpiryValue)}>
                  <SelectTrigger id={`${id}-expiry`} className="w-44">
                    <SelectValue>{(current: string | null) => expiryLabel(current)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {EXPIRY_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
                  "Create key"
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
