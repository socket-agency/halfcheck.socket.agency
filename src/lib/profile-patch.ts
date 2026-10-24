export interface ProfileFields {
  name: string;
  email: string;
}

export interface ProfilePatchBody {
  name?: string;
  email?: string;
  currentPassword?: string;
}

/**
 * What the account form sends: only the fields that changed, and the current
 * password only alongside an email change (the server demands it there and
 * rejects it otherwise). `null` means there is nothing to save.
 */
export function profilePatch(current: ProfileFields, draft: ProfileFields, currentPassword: string): ProfilePatchBody | null {
  const name = draft.name.trim();
  const email = draft.email.trim().toLowerCase();
  const body: ProfilePatchBody = {};
  if (name !== current.name.trim()) body.name = name;
  if (email !== current.email.trim().toLowerCase()) {
    if (!currentPassword) throw new Error("Enter your current password to change your email.");
    body.email = email;
    body.currentPassword = currentPassword;
  }
  return Object.keys(body).length > 0 ? body : null;
}
