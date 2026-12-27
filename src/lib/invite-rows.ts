import type { InviteRow } from "@/components/members-panel";
import { listPendingInvites, type InvitePlace } from "@/lib/data/invites";

const EXPIRY_DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** A fixed locale and time zone, so the server and the browser render the same text. */
export function formatInviteExpiry(expiresAt: Date): string {
  return EXPIRY_DAY.format(expiresAt);
}

/** The pending invites of one members screen, ready to render. */
export async function pendingInviteRows(place: InvitePlace): Promise<InviteRow[]> {
  const pending = await listPendingInvites(place);
  return pending.map(({ id, email, role, inviterName, expiresAt }) => ({
    id,
    email,
    role,
    inviterName,
    expiresOn: formatInviteExpiry(expiresAt),
  }));
}
