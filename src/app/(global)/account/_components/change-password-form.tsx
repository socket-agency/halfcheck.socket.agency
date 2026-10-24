"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiFetch } from "@/lib/api-client";

export function ChangePasswordForm() {
  const id = useId();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError("The new password needs at least 8 characters.");
      return;
    }
    if (newPassword !== confirm) {
      setError("The two new passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/api/auth/change-password", { json: { currentPassword, newPassword } });
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      toast.success("Password changed");
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not change the password");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <h2 className="text-base font-medium">Password</h2>
      <div className="space-y-2">
        <Label htmlFor={`${id}-current`}>Current password</Label>
        <Input id={`${id}-current`} type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-new`}>New password</Label>
        <Input id={`${id}-new`} type="password" autoComplete="new-password" required minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} aria-describedby={`${id}-new-hint`} />
        <p id={`${id}-new-hint`} className="text-xs text-muted-foreground">At least 8 characters.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-confirm`}>New password again</Label>
        <Input id={`${id}-confirm`} type="password" autoComplete="new-password" required value={confirm} onChange={(event) => setConfirm(event.target.value)} />
      </div>
      {error ? (
        <p role="alert" className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="outline" disabled={saving || !currentPassword || !newPassword || !confirm}>
        {saving ? (
          <>
            <Loader2 className="animate-spin" aria-hidden />
            Changing…
          </>
        ) : (
          "Change password"
        )}
      </Button>
    </form>
  );
}
