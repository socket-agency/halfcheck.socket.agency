import { NextResponse } from "next/server";
import type { AgencyRole, ProjectRole } from "@/db/schema";
import { createInvite, deleteInvite, INVITE_TTL_DAYS, retireOlderInvites } from "@/lib/data/invites";
import { getUserById } from "@/lib/data/users";
import { jsonError } from "@/lib/http";
import { inviteLinkOrigin, isMailConfigured, sendMail, type MailMessage } from "@/lib/mail";
import { inviteAddressLimiter, inviteRecipientLimiter, inviteSenderLimiter } from "@/lib/rate-limit";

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

const DOTLESS_MAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

/**
 * The mailbox that an address delivers to, for counting only: `name+tag@` and,
 * at Gmail, dotted spellings all reach the same person. Mail still goes to the
 * address as it was typed.
 */
export function inviteLimiterKey(email: string): string {
  const at = email.lastIndexOf("@");
  const domain = email.slice(at + 1);
  const local = email.slice(0, at).split("+")[0];
  return DOTLESS_MAIL_DOMAINS.has(domain) ? `${local.replaceAll(".", "")}@gmail.com` : `${local}@${domain}`;
}

type Verdict = { success: boolean; reason?: string };

function passed(verdict: Verdict): boolean {
  if (verdict.reason === "timeout") throw new Error("The rate-limit store timed out");
  return verdict.success;
}

/**
 * Invite email reaches people who never asked for it, so it is capped per
 * sender, per sender and mailbox, and per mailbox overall. The sender's own
 * cap is the strict one: nobody else can use it up, and creating more
 * agencies does not raise it. The refusal for
 * a mailbox says nothing about who else invited it. When the store behind the
 * limits cannot be reached, nothing is sent. Returns the refusal, or null.
 */
async function inviteLimit(invite: InviteRequest): Promise<NextResponse | null> {
  try {
    if (!passed(await inviteSenderLimiter.limit(invite.invitedBy))) {
      return jsonError(429, "You have sent too many invites in the last hour. Try again later.");
    }
    const mailbox = inviteLimiterKey(invite.email);
    if (
      !passed(await inviteRecipientLimiter.limit(`${invite.invitedBy}:${mailbox}`)) ||
      !passed(await inviteAddressLimiter.limit(mailbox))
    ) {
      return jsonError(429, "No more invites can be sent to this address today. Try again tomorrow.");
    }
    return null;
  } catch (failure) {
    console.error("Invite rate limiter is unreachable", failure);
    return jsonError(503, "Invites are temporarily unavailable. Please try again in a minute.");
  }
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

  const refusal = await inviteLimit(invite);
  if (refusal) return refusal;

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
