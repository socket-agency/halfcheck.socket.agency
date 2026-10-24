"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiFetch } from "@/lib/api-client";

interface AgencyFields {
  slug: string;
  name: string;
  allowClientApiKeys: boolean;
}

export function AgencySettingsForm({ agency }: { agency: AgencyFields }) {
  const id = useId();
  const router = useRouter();
  const [name, setName] = useState(agency.name);
  const [allowClientApiKeys, setAllowClientApiKeys] = useState(agency.allowClientApiKeys);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty = name.trim() !== agency.name || allowClientApiKeys !== agency.allowClientApiKeys;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("The agency needs a name.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/${encodeURIComponent(agency.slug)}`, {
        method: "PATCH",
        json: {
          ...(trimmed !== agency.name ? { name: trimmed } : {}),
          ...(allowClientApiKeys !== agency.allowClientApiKeys ? { allowClientApiKeys } : {}),
        },
      });
      toast.success("Settings saved");
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input id={`${id}-name`} autoComplete="organization" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="flex items-start justify-between gap-4 rounded-xl border border-border p-4">
        <div className="space-y-1">
          <p id={`${id}-keys-label`} className="text-sm font-medium">
            Clients can create API keys
          </p>
          <p id={`${id}-keys-hint`} className="text-xs text-muted-foreground">
            A client&apos;s key only ever reaches the projects that client is on.
          </p>
        </div>
        <Switch
          checked={allowClientApiKeys}
          onCheckedChange={setAllowClientApiKeys}
          aria-labelledby={`${id}-keys-label`}
          aria-describedby={`${id}-keys-hint`}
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
  );
}
