"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserPlus } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { UserAvatar } from "@/components/user-avatar";
import { useCurrentUser } from "@/components/user-provider";
import { ApiError, apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface MemberRow {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: string;
}

export interface RoleOption {
  value: string;
  label: string;
  hint: string;
}

interface Props {
  title: string;
  description: string;
  members: MemberRow[];
  roles: RoleOption[];
  defaultRole: string;
  /** `POST` adds, `PATCH`/`DELETE` on `${apiBase}/${userId}` change or remove. */
  apiBase: string;
  /** False while outbound email is not set up, when only existing accounts can be added. */
  invitesEnabled: boolean;
  /** Shown under the list, for access that exists without a row here. */
  footnote?: string;
}

function RoleSelect({
  id,
  value,
  roles,
  onChange,
  disabled,
  label,
}: {
  id?: string;
  value: string;
  roles: RoleOption[];
  onChange: (role: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  const labelOf = (role: string | null) => roles.find((option) => option.value === role)?.label ?? "Role";
  return (
    <Select value={value} onValueChange={(next) => next && onChange(next)} disabled={disabled}>
      <SelectTrigger id={id} size="sm" aria-label={label} className="w-36">
        <SelectValue>{(current: string | null) => labelOf(current)}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {roles.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function MembersPanel({ title, description, members, roles, defaultRole, apiBase, invitesEnabled, footnote }: Props) {
  const router = useRouter();
  const me = useCurrentUser();
  const [pending, startTransition] = useTransition();
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [confirmingUserId, setConfirmingUserId] = useState<string | null>(null);

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function changeRole(member: MemberRow, role: string) {
    if (role === member.role) return;
    setBusyUserId(member.userId);
    try {
      await apiFetch(`${apiBase}/${encodeURIComponent(member.userId)}`, { method: "PATCH", json: { role } });
      toast.success(`${member.name} is now ${roles.find((option) => option.value === role)?.label.toLowerCase() ?? role}`);
      refresh();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Could not change the role");
    } finally {
      setBusyUserId(null);
    }
  }

  async function remove(member: MemberRow) {
    setBusyUserId(member.userId);
    try {
      await apiFetch(`${apiBase}/${encodeURIComponent(member.userId)}`, { method: "DELETE" });
      toast.success(`${member.name} removed`);
      setConfirmingUserId(null);
      refresh();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Could not remove the member");
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <AddMemberDialog roles={roles} defaultRole={defaultRole} apiBase={apiBase} invitesEnabled={invitesEnabled} onAdded={refresh} />
      </div>

      {members.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="text-base font-medium">Nobody here yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Add someone by email to give them access.</p>
        </div>
      ) : (
        <ul className={cn("divide-y divide-border rounded-xl border border-border", pending && "opacity-70")} aria-busy={pending}>
          {members.map((member) => {
            const self = member.userId === me.id;
            const busy = busyUserId === member.userId;
            const confirming = confirmingUserId === member.userId;
            return (
              <li key={member.userId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <UserAvatar name={member.name} avatarUrl={member.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium break-words sm:truncate">
                    {member.name}
                    {self ? <span className="ml-2 text-xs font-normal text-muted-foreground">You</span> : null}
                  </p>
                  <p className="text-xs break-all text-muted-foreground sm:truncate">{member.email}</p>
                </div>
                {confirming ? (
                  <div className="flex w-full flex-wrap items-center gap-2 pl-11 sm:w-auto sm:pl-0" role="group" aria-label={`Remove ${member.name}?`}>
                    <span className="text-sm">Remove {member.name}?</span>
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => void remove(member)}>
                      {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                      Remove
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmingUserId(null)}>
                      Keep
                    </Button>
                  </div>
                ) : (
                  <div className="flex w-full items-center gap-2 pl-11 sm:w-auto sm:pl-0">
                    <RoleSelect
                      value={member.role}
                      roles={roles}
                      onChange={(role) => void changeRole(member, role)}
                      disabled={self || busy}
                      label={`Role of ${member.name}`}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-primary"
                      disabled={self || busy}
                      onClick={() => setConfirmingUserId(member.userId)}
                    >
                      Remove
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {footnote ? <p className="text-xs text-muted-foreground">{footnote}</p> : null}
    </div>
  );
}

type AddResult = { invited: false; userId: string; role: string } | { invited: true; email: string };

function AddMemberDialog({
  roles,
  defaultRole,
  apiBase,
  invitesEnabled,
  onAdded,
}: {
  roles: RoleOption[];
  defaultRole: string;
  apiBase: string;
  invitesEnabled: boolean;
  onAdded: () => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(defaultRole);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setEmail("");
    setRole(defaultRole);
    setError(null);
    setSubmitting(false);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    const address = email.trim().toLowerCase();
    try {
      const result = await apiFetch<AddResult>(apiBase, { json: { email: address, role } });
      toast.success(result.invited ? `Invite sent to ${address}` : `${address} added`);
      handleOpenChange(false);
      onAdded();
    } catch (failure) {
      setSubmitting(false);
      setError(failure instanceof ApiError ? failure.message : "Could not add the member");
    }
  }

  const selectedRole = roles.find((option) => option.value === role);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button />}>
        <UserPlus aria-hidden data-icon="inline-start" />
        Add member
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <DialogHeader>
            <DialogTitle>Add a member</DialogTitle>
            <DialogDescription>
              {invitesEnabled
                ? "Someone with an account joins right away. Someone new gets an email with a link to set up their own account."
                : "Someone with an account joins right away. New accounts are created through an emailed invite, and outbound email is not set up yet, so only people who already have an account can be added."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`${id}-email`}>Email</Label>
              <Input
                id={`${id}-email`}
                type="email"
                inputMode="email"
                autoComplete="off"
                spellCheck={false}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-role`}>Role</Label>
              <RoleSelect id={`${id}-role`} value={role} roles={roles} onChange={setRole} />
              {selectedRole ? <p className="text-xs text-muted-foreground">{selectedRole.hint}</p> : null}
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
            <Button type="submit" disabled={submitting || !email.trim()} className="hover:bg-primary/90">
              {submitting ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden />
                  Adding…
                </>
              ) : (
                "Add member"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
