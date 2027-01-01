import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type Executor } from "@/db";
import {
  agencies,
  agencyMembers,
  agencyRoles,
  invites,
  projectMembers,
  projectRoles,
  projects,
  users,
  type AgencyRole,
  type Invite,
  type ProjectRole,
  type User,
} from "@/db/schema";
import { isUniqueViolation } from "@/lib/http";
import { DataError } from "./errors";
import { liveUser } from "./shared";
import { createUser, findUserByEmail } from "./users";

export const INVITE_TTL_DAYS = 7;
const INVITE_TTL_MS = INVITE_TTL_DAYS * 24 * 60 * 60 * 1000;

const INVALID_LINK = "This invite link is no longer valid. Ask for a new invite.";

/** Only the hash is stored, so a copy of the database cannot be used to accept an invite. */
export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface InviteTarget {
  email: string;
  agencyId: string;
  /** `null` invites to the agency team; otherwise to this single project. */
  projectId: string | null;
  role: AgencyRole | ProjectRole;
  invitedBy: string | null;
}

/** Stores an invite and returns its secret exactly once. */
export async function createInvite(target: InviteTarget): Promise<{ invite: Invite; token: string }> {
  const token = randomBytes(32).toString("base64url");
  const [invite] = await db
    .insert(invites)
    .values({ ...target, tokenHash: hashInviteToken(token), expiresAt: new Date(Date.now() + INVITE_TTL_MS) })
    .returning();
  return { invite, token };
}

export async function deleteInvite(inviteId: string): Promise<void> {
  await db.delete(invites).where(eq(invites.id, inviteId));
}

const samePlace = (place: Pick<Invite, "email" | "agencyId" | "projectId">) =>
  and(
    eq(invites.email, place.email),
    eq(invites.agencyId, place.agencyId),
    place.projectId ? eq(invites.projectId, place.projectId) : isNull(invites.projectId),
    isNull(invites.acceptedAt),
  );

/** Once a newer invite has reached the person, the earlier links to the same place stop working. */
export async function retireOlderInvites(newest: Invite): Promise<void> {
  await db.delete(invites).where(and(samePlace(newest), ne(invites.id, newest.id)));
}

/** A person who was added directly has no use for a pending link to the same place. */
export async function retirePendingInvites(
  place: Pick<Invite, "email" | "agencyId" | "projectId">,
  executor: Executor = db,
): Promise<void> {
  await executor.delete(invites).where(samePlace(place));
}

/**
 * Removing a person also cancels the unused links that would let their
 * address back in: every link into the agency, or only those into one project.
 */
export async function cancelInvitesFor(
  scope: { email: string; agencyId: string } | { email: string; projectId: string },
  executor: Executor = db,
): Promise<void> {
  await executor
    .delete(invites)
    .where(
      and(
        eq(invites.email, scope.email),
        "projectId" in scope ? eq(invites.projectId, scope.projectId) : eq(invites.agencyId, scope.agencyId),
        isNull(invites.acceptedAt),
      ),
    );
}

/**
 * An invite is only as good as its sender's right to add people: the sender
 * must still be an owner of the agency or, for a project invite, a manager of
 * that project. Removing the sender therefore cancels what they sent.
 */
async function senderMayStillAdd(invite: Pick<Invite, "invitedBy" | "agencyId" | "projectId">, executor: Executor): Promise<boolean> {
  if (!invite.invitedBy) return false;
  const [owner] = await executor
    .select({ id: agencyMembers.id })
    .from(agencyMembers)
    .innerJoin(users, eq(agencyMembers.userId, users.id))
    .where(
      and(
        eq(agencyMembers.agencyId, invite.agencyId),
        eq(agencyMembers.userId, invite.invitedBy),
        eq(agencyMembers.role, "owner"),
        liveUser,
      ),
    )
    .limit(1);
  if (owner) return true;
  if (!invite.projectId) return false;
  const [manager] = await executor
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .innerJoin(users, eq(projectMembers.userId, users.id))
    .where(
      and(
        eq(projectMembers.projectId, invite.projectId),
        eq(projectMembers.userId, invite.invitedBy),
        eq(projectMembers.role, "manager"),
        liveUser,
      ),
    )
    .limit(1);
  return manager !== undefined;
}

/** One members screen: the agency team (`projectId` null) or a single project. */
export interface InvitePlace {
  agencyId: string;
  projectId: string | null;
}

const pendingIn = (place: InvitePlace) =>
  and(
    eq(invites.agencyId, place.agencyId),
    place.projectId ? eq(invites.projectId, place.projectId) : isNull(invites.projectId),
    isNull(invites.acceptedAt),
  );

export interface PendingInviteRow {
  id: string;
  email: string;
  role: AgencyRole | ProjectRole;
  inviterName: string | null;
  expiresAt: Date;
}

const invitee = alias(users, "invitee");

/** The links into one place that still work, newest first. */
export async function listPendingInvites(place: InvitePlace): Promise<PendingInviteRow[]> {
  const rows = await db
    .select({
      id: invites.id,
      email: invites.email,
      role: invites.role,
      expiresAt: invites.expiresAt,
      invitedBy: invites.invitedBy,
      agencyId: invites.agencyId,
      projectId: invites.projectId,
      inviterName: users.name,
    })
    .from(invites)
    .leftJoin(users, eq(invites.invitedBy, users.id))
    .leftJoin(invitee, eq(invites.email, invitee.email))
    .where(and(pendingIn(place), gt(invites.expiresAt, new Date()), isNull(invitee.id)))
    .orderBy(desc(invites.createdAt));
  const rightOfSender = new Map<string | null, Promise<boolean>>();
  for (const row of rows) {
    if (!rightOfSender.has(row.invitedBy)) rightOfSender.set(row.invitedBy, senderMayStillAdd(row, db));
  }
  const working = await Promise.all(rows.map((row) => rightOfSender.get(row.invitedBy)));
  return rows
    .filter((_, index) => working[index])
    .map(({ id, email, role, inviterName, expiresAt }) => ({ id, email, role, inviterName, expiresAt }));
}

/** Cancels one unused link of the place. False when the place has no such link. */
export async function revokeInvite(place: InvitePlace, inviteId: string): Promise<boolean> {
  const [revoked] = await db
    .delete(invites)
    .where(and(eq(invites.id, inviteId), pendingIn(place)))
    .returning({ id: invites.id });
  return revoked !== undefined;
}

/** Adds the person to the place that an invite names. False for a role that does not fit the place. */
async function giveMembership(invite: Invite, userId: string, executor: Executor): Promise<boolean> {
  if (invite.projectId) {
    if (!(projectRoles as readonly string[]).includes(invite.role)) return false;
    await executor
      .insert(projectMembers)
      .values({ projectId: invite.projectId, userId, role: invite.role as ProjectRole })
      .onConflictDoNothing();
    return true;
  }
  if (!(agencyRoles as readonly string[]).includes(invite.role)) return false;
  await executor
    .insert(agencyMembers)
    .values({ agencyId: invite.agencyId, userId, role: invite.role as AgencyRole })
    .onConflictDoNothing();
  return true;
}

/**
 * Opening one link proves control of the address, and that proof covers every
 * other working link sent to it. Without this, the first link would create
 * the account and leave the others with nothing to set up. Newest first, so
 * that the latest role wins when two links lead to the same place.
 */
async function useOtherInvites(opened: Invite, userId: string, executor: Executor): Promise<void> {
  const others = await executor
    .select()
    .from(invites)
    .where(
      and(
        eq(invites.email, opened.email),
        ne(invites.id, opened.id),
        isNull(invites.acceptedAt),
        gt(invites.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(invites.createdAt))
    .for("update");

  const used: string[] = [];
  for (const other of others) {
    if ((await senderMayStillAdd(other, executor)) && (await giveMembership(other, userId, executor))) used.push(other.id);
  }
  if (used.length > 0) await executor.update(invites).set({ acceptedAt: new Date() }).where(inArray(invites.id, used));
}

const usable = (token: string) =>
  and(eq(invites.tokenHash, hashInviteToken(token)), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date()));

export interface PendingInvite {
  email: string;
  role: AgencyRole | ProjectRole;
  agencyName: string;
  projectName: string | null;
  inviterName: string | null;
  expiresAt: Date;
  /** True when an account for the address appeared after the invite was sent. */
  hasAccount: boolean;
}

/** What the invite page shows, or null for a link that is unknown, used, expired or cancelled. */
export async function findPendingInvite(token: string): Promise<PendingInvite | null> {
  const [row] = await db
    .select({
      email: invites.email,
      role: invites.role,
      expiresAt: invites.expiresAt,
      invitedBy: invites.invitedBy,
      agencyId: invites.agencyId,
      projectId: invites.projectId,
      agencyName: agencies.name,
      projectName: projects.name,
    })
    .from(invites)
    .innerJoin(agencies, eq(invites.agencyId, agencies.id))
    .leftJoin(projects, eq(invites.projectId, projects.id))
    .where(usable(token))
    .limit(1);
  if (!row || !(await senderMayStillAdd(row, db))) return null;

  const account = await findUserByEmail(row.email);
  if (account?.isDeleted) return null;
  const [inviter] = await db.select({ name: users.name }).from(users).where(eq(users.id, row.invitedBy!)).limit(1);
  return {
    email: row.email,
    role: row.role,
    agencyName: row.agencyName,
    projectName: row.projectName,
    expiresAt: row.expiresAt,
    inviterName: inviter?.name ?? null,
    hasAccount: account !== null,
  };
}

export interface AcceptedInvite {
  user: User;
  /** Where the person lands after signing in. */
  landingPath: string;
}

/**
 * Uses the link up, creates the account and gives the membership, here and in
 * every other place that the address has a working invite to. Holding the
 * link proves control of the address, so the new person chooses their own
 * name and password here; nobody else ever sets them. Acceptances for one
 * address run one after another, so two links opened at the same moment
 * cannot leave one of them unused. The link never joins an
 * account that already exists: that account is added directly, by its email.
 */
export async function acceptInvite(token: string, account: { name: string; password: string }): Promise<AcceptedInvite> {
  try {
    return await db.transaction(async (tx) => {
      const [addressed] = await tx.select({ email: invites.email }).from(invites).where(usable(token)).limit(1);
      if (!addressed) throw new DataError("not_found", INVALID_LINK);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${addressed.email}))`);

      const [invite] = await tx.update(invites).set({ acceptedAt: new Date() }).where(usable(token)).returning();
      if (!invite || !(await senderMayStillAdd(invite, tx))) throw new DataError("not_found", INVALID_LINK);

      const existing = await findUserByEmail(invite.email, tx);
      if (existing) {
        throw new DataError(
          "conflict",
          existing.isDeleted
            ? `The account for ${invite.email} has been deactivated`
            : `${invite.email} already has an account, so this link has nothing to set up. Sign in and ask to be added again; it takes effect at once.`,
        );
      }
      const user = await createUser({ name: account.name, email: invite.email, password: account.password }, tx);

      if (!(await giveMembership(invite, user.id, tx))) throw new DataError("invalid", INVALID_LINK);
      await useOtherInvites(invite, user.id, tx);

      const [agency] = await tx.select({ slug: agencies.slug }).from(agencies).where(eq(agencies.id, invite.agencyId)).limit(1);
      if (!invite.projectId) return { user, landingPath: `/${agency.slug}` };
      const [project] = await tx.select({ slug: projects.slug }).from(projects).where(eq(projects.id, invite.projectId)).limit(1);
      return { user, landingPath: `/${agency.slug}/${project.slug}` };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DataError("conflict", "An account for this email was created a moment ago. Open the link again.");
    }
    throw err;
  }
}
