import { NextResponse } from "next/server";
import type { AgencyRole, ProjectRole } from "@/db/schema";
import { createInvite, deleteInvite, INVITE_TTL_DAYS, retireOlderInvites } from "@/lib/data/invites";
import { getUserById } from "@/lib/data/users";
import { jsonError } from "@/lib/http";
import { inviteLinkOrigin, isMailConfigured, sendMail, type MailMessage } from "@/lib/mail";

export interface InviteRequest {
  email: string;
  role: AgencyRole | ProjectRole;
  agency: { id: string; name: string };
  /** Set when the invite is to a single project of the agency. */
  project: { id: string; name: string } | null;
  invitedBy: string;
}

const MAX_NAME_LENGTH = 80;

/** Names are written by users. In an email they stay on one line, without control characters, and short. */
function oneLine(name: string): string {
  const flat = name.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > MAX_NAME_LENGTH ? `${flat.slice(0, MAX_NAME_LENGTH - 1)}…` : flat;
}

export function inviteMail(input: {
  to: string;
  link: string;
  agencyName: string;
  projectName: string | null;
  inviterName: string | null;
}): MailMessage {
  const agency = oneLine(input.agencyName);
  const place = input.projectName ? `${oneLine(input.projectName)} at ${agency}` : agency;
  const opening = input.inviterName ? `${oneLine(input.inviterName)} invited you to ${place}.` : `You are invited to ${place}.`;
  return {
    to: input.to,
    subject: `You are invited to ${place}`,
    text: [
      opening,
      "",
      "Open this link to choose your name and password:",
      input.link,
      "",
      `The link works once and expires in ${INVITE_TTL_DAYS} days. If you did not expect this, ignore this email and no account is created.`,
    ].join("\n"),
  };
}

/**
 * Answers a request to add an address that has no account. A new account is
 * only ever created by its owner through an emailed link, so while outbound
 * email is not set up nobody new can be added.
 */
export async function inviteByEmail(invite: InviteRequest): Promise<NextResponse> {
  if (!isMailConfigured()) {
    return jsonError(
      403,
      `No account exists for ${invite.email}. New people join through an emailed invite, and outbound email is not set up for this site yet, so new accounts cannot be created.`,
    );
  }

  const [{ invite: stored, token }, inviter] = await Promise.all([
    createInvite({
      email: invite.email,
      agencyId: invite.agency.id,
      projectId: invite.project?.id ?? null,
      role: invite.role,
      invitedBy: invite.invitedBy,
    }),
    getUserById(invite.invitedBy),
  ]);

  try {
    await sendMail(
      inviteMail({
        to: invite.email,
        link: `${inviteLinkOrigin()}/invite/${token}`,
        agencyName: invite.agency.name,
        projectName: invite.project?.name ?? null,
        inviterName: inviter?.name ?? null,
      }),
    );
  } catch (failure) {
    console.error("Invite email could not be sent", failure);
    await deleteInvite(stored.id);
    return jsonError(502, `The invite email to ${invite.email} could not be sent, so nothing was saved. Try again in a minute.`);
  }

  await retireOlderInvites(stored);
  return NextResponse.json({ invited: true, email: invite.email, expiresAt: stored.expiresAt }, { status: 202 });
}
