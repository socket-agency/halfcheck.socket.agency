"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mail, UserPlus } from "lucide-react";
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
import { UserAvatar } from "@/components/user-avatar";
import { useCurrentUser } from "@/components/user-provider";
import { useFocusNext } from "@/hooks/use-focus-next";
import { ApiError, apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface MemberRow {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: string;
}

/** A link that was emailed to someone who has not set up their account yet. */
export interface InviteRow {
  id: string;
  email: string;
  role: string;
  inviterName: string | null;
  /** Already formatted on the server, for example "3 Jan". */
  expiresOn: string;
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
  invites: InviteRow[];
  roles: RoleOption[];
  defaultRole: string;
  /** `POST` adds, `PATCH`/`DELETE` on `${apiBase}/${userId}` change or remove, `DELETE` on `${apiBase}/invites/${id}` cancels an invite. */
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

export function MembersPanel({ title, description, members, invites, roles, defaultRole, apiBase, invitesEnabled, footnote }: Props) {
  const router = useRouter();
  const me = useCurrentUser();
  const [pending, startTransition] = useTransition();
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [confirmingUserId, setConfirmingUserId] = useState<string | null>(null);
  const id = useId();
  const invitesHeadingId = `${id}-invites`;
  const addButtonId = `${id}-add`;
  const removeButtonId = (userId: string) => `${id}-remove-${userId}`;
  const cancelButtonId = (inviteId: string) => `${id}-cancel-${inviteId}`;
  const focusNext = useFocusNext();
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [confirmingInviteId, setConfirmingInviteId] = useState<string | null>(null);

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
      focusNext(addButtonId);
      refresh();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Could not remove the member");
    } finally {
      setBusyUserId(null);
    }
  }

  async function cancelInvite(invite: InviteRow) {
    setBusyInviteId(invite.id);
    try {
      await apiFetch(`${apiBase}/invites/${encodeURIComponent(invite.id)}`, { method: "DELETE" });
      toast.success(`Invite to ${invite.email} cancelled`);
      setConfirmingInviteId(null);
      focusNext(addButtonId);
      refresh();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Could not cancel the invite");
    } finally {
      setBusyInviteId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <AddMemberDialog triggerId={addButtonId} roles={roles} defaultRole={defaultRole} apiBase={apiBase} invitesEnabled={invitesEnabled} onAdded={refresh} />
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
                  <ConfirmRow
                    question={`Remove ${member.name}?`}
                    confirmLabel="Remove"
                    busy={busy}
                    className="w-full pl-11 sm:w-auto sm:pl-0"
                    onConfirm={() => void remove(member)}
                    onKeep={() => {
                      setConfirmingUserId(null);
                      focusNext(removeButtonId(member.userId));
                    }}
                  />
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
                      id={removeButtonId(member.userId)}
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

      {invites.length > 0 ? (
        <section aria-labelledby={invitesHeadingId} className="space-y-3 pt-2">
          <div className="space-y-1">
            <h2 id={invitesHeadingId} className="text-base font-medium">
              Pending invites
            </h2>
            <p className="text-sm text-muted-foreground">
              These people got a link by email and have not set up their account yet.
            </p>
          </div>
          <ul className={cn("divide-y divide-border rounded-xl border border-border", pending && "opacity-70")} aria-busy={pending}>
            {invites.map((invite) => {
              const busy = busyInviteId === invite.id;
              const roleLabel = roles.find((option) => option.value === invite.role)?.label.toLowerCase() ?? invite.role;
              return (
                <li key={invite.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <Mail className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium break-all sm:truncate">{invite.email}</p>
                    <p className="text-xs text-muted-foreground">
                      Invited as {roleLabel}
                      {invite.inviterName ? ` by ${invite.inviterName}` : ""}. The link expires on {invite.expiresOn}.
                    </p>
                  </div>
                  {confirmingInviteId === invite.id ? (
                    <ConfirmRow
                      question="Cancel this invite?"
                      label={`Cancel invite to ${invite.email}?`}
                      confirmLabel="Cancel invite"
                      busy={busy}
                      className="w-full pl-11 sm:w-auto sm:pl-0"
                      onConfirm={() => void cancelInvite(invite)}
                      onKeep={() => {
                        setConfirmingInviteId(null);
                        focusNext(cancelButtonId(invite.id));
                      }}
                    />
                  ) : (
                    <div className="flex w-full items-center gap-2 pl-11 sm:w-auto sm:pl-0">
                      <Button
                        id={cancelButtonId(invite.id)}
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-primary"
                        aria-label={`Cancel invite to ${invite.email}`}
                        onClick={() => setConfirmingInviteId(invite.id)}
                      >
                        Cancel invite
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

type AddResult = { invited: false; userId: string; role: string } | { invited: true; email: string };

function AddMemberDialog({
  triggerId,
  roles,
  defaultRole,
  apiBase,
  invitesEnabled,
  onAdded,
}: {
  triggerId: string;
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
      <DialogTrigger id={triggerId} render={<Button />}>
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
