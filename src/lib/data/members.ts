import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { db, type Executor } from "@/db";
import {
  agencyMembers,
  projectMembers,
  projects,
  users,
  type AgencyRole,
  type ProjectRole,
} from "@/db/schema";
import { isUniqueViolation } from "@/lib/http";
import { effectiveRole, type EffectiveRole } from "@/lib/permissions";
import type { AddAgencyMemberInput, AddProjectMemberInput } from "@/lib/schemas/member";
import { announceAccessChange, announceChange } from "./announce";
import { DataError } from "./errors";
import { agencyRoleOf, liveUser, lockAgency, publicUserColumns } from "./shared";
import { cancelInvitesFor, retirePendingInvites } from "./invites";
import { findAccountForMembership } from "./users";

export interface AgencyMemberRow {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: AgencyRole;
  createdAt: Date;
}

export interface ProjectMemberRow {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: ProjectRole;
  createdAt: Date;
}

export interface Person {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: EffectiveRole;
}

export interface MembershipResult {
  userId: string;
  role: AgencyRole | ProjectRole;
}

// --- Agency -----------------------------------------------------------------

export async function listAgencyMembers(agencyId: string): Promise<AgencyMemberRow[]> {
  return db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
      role: agencyMembers.role,
      createdAt: agencyMembers.createdAt,
    })
    .from(agencyMembers)
    .innerJoin(users, eq(agencyMembers.userId, users.id))
    .where(and(eq(agencyMembers.agencyId, agencyId), liveUser))
    .orderBy(asc(users.name), asc(users.id));
}

/** Adds the account behind the email, or returns null when the address has no account to add. */
export async function addAgencyMember(agencyId: string, input: AddAgencyMemberInput): Promise<MembershipResult | null> {
  try {
    const added = await db.transaction(async (tx) => {
      const user = await findAccountForMembership(input.email, tx);
      if (!user) return null;
      await tx.insert(agencyMembers).values({ agencyId, userId: user.id, role: input.role });
      await retirePendingInvites({ email: user.email, agencyId, projectId: null }, tx);
      return { userId: user.id, role: input.role };
    });
    if (added) announceChange({ agencyId, kind: "structure", userId: added.userId });
    return added;
  } catch (err) {
    if (isUniqueViolation(err)) throw new DataError("conflict", `${input.email} is already a member of this agency`);
    throw err;
  }
}

async function countOtherOwners(agencyId: string, userId: string, executor: Executor): Promise<number> {
  const rows = await executor
    .select({ id: agencyMembers.id })
    .from(agencyMembers)
    .innerJoin(users, eq(agencyMembers.userId, users.id))
    .where(
      and(
        eq(agencyMembers.agencyId, agencyId),
        eq(agencyMembers.role, "owner"),
        ne(agencyMembers.userId, userId),
        liveUser,
      ),
    );
  return rows.length;
}

async function assertNotLastOwner(agencyId: string, userId: string, tx: Executor): Promise<void> {
  await lockAgency(agencyId, tx);
  const role = await agencyRoleOf(agencyId, userId, tx);
  if (role === "owner" && (await countOtherOwners(agencyId, userId, tx)) === 0) {
    throw new DataError("conflict", "An agency needs at least one owner");
  }
}

export async function updateAgencyMemberRole(agencyId: string, userId: string, role: AgencyRole): Promise<void> {
  await db.transaction(async (tx) => {
    if (role !== "owner") await assertNotLastOwner(agencyId, userId, tx);
    const [updated] = await tx
      .update(agencyMembers)
      .set({ role })
      .where(and(eq(agencyMembers.agencyId, agencyId), eq(agencyMembers.userId, userId)))
      .returning({ id: agencyMembers.id });
    if (!updated) throw new DataError("not_found", "Not a member of this agency");
  });
  announceChange({ agencyId, kind: "structure", userId });
}

/** Leaving the agency also leaves every project in it, so "Remove" means no access at all. */
export async function removeAgencyMember(agencyId: string, userId: string): Promise<boolean> {
  const left = await db.transaction(async (tx) => {
    await assertNotLastOwner(agencyId, userId, tx);
    const [removed] = await tx
      .delete(agencyMembers)
      .where(and(eq(agencyMembers.agencyId, agencyId), eq(agencyMembers.userId, userId)))
      .returning({ id: agencyMembers.id });
    if (!removed) return false;
    await tx.delete(projectMembers).where(
      and(
        eq(projectMembers.userId, userId),
        inArray(projectMembers.projectId, tx.select({ id: projects.id }).from(projects).where(eq(projects.agencyId, agencyId))),
      ),
    );
    const [person] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
    if (person) await cancelInvitesFor({ email: person.email, agencyId }, tx);
    return true;
  });
  if (left) announceChange({ agencyId, kind: "structure", userId });
  return left;
}

// --- Project ----------------------------------------------------------------

export async function listProjectMembers(projectId: string): Promise<ProjectMemberRow[]> {
  return db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
      role: projectMembers.role,
      createdAt: projectMembers.createdAt,
    })
    .from(projectMembers)
    .innerJoin(users, eq(projectMembers.userId, users.id))
    .where(and(eq(projectMembers.projectId, projectId), liveUser))
    .orderBy(asc(users.name), asc(users.id));
}

/** Everyone who can be assigned on the project, split into the two teams of the user picker. */
export async function listProjectPeople(projectId: string): Promise<{ agencyTeam: Person[]; clients: Person[] }> {
  const [project] = await db
    .select({ agencyId: projects.agencyId })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!project) return { agencyTeam: [], clients: [] };

  const staff = await db
    .select({ ...publicUserColumns, agencyRole: agencyMembers.role })
    .from(agencyMembers)
    .innerJoin(users, eq(agencyMembers.userId, users.id))
    .where(and(eq(agencyMembers.agencyId, project.agencyId), liveUser));
  const members = await db
    .select({ ...publicUserColumns, projectRole: projectMembers.role })
    .from(projectMembers)
    .innerJoin(users, eq(projectMembers.userId, users.id))
    .where(and(eq(projectMembers.projectId, projectId), liveUser));

  const people = new Map<string, Person>();
  for (const { agencyRole, ...user } of staff) {
    const projectRole = members.find((m) => m.id === user.id)?.projectRole ?? null;
    people.set(user.id, { ...user, role: effectiveRole({ agencyRole, projectRole })! });
  }
  for (const { projectRole, ...user } of members) {
    if (!people.has(user.id)) people.set(user.id, { ...user, role: projectRole });
  }

  const sorted = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  return {
    agencyTeam: sorted.filter((p) => p.role !== "client"),
    clients: sorted.filter((p) => p.role === "client"),
  };
}

/** Adds the account behind the email, or returns null when the address has no account to add. */
export async function addProjectMember(projectId: string, input: AddProjectMemberInput): Promise<MembershipResult | null> {
  try {
    const added = await db.transaction(async (tx) => {
      const user = await findAccountForMembership(input.email, tx);
      if (!user) return null;
      const [inserted] = await tx
        .insert(projectMembers)
        .values({ projectId, userId: user.id, role: input.role })
        .returning({ projectId: projectMembers.projectId });
      const [project] = await tx.select({ agencyId: projects.agencyId }).from(projects).where(eq(projects.id, inserted.projectId)).limit(1);
      await retirePendingInvites({ email: user.email, agencyId: project.agencyId, projectId }, tx);
      return { userId: user.id, role: input.role };
    });
    if (added) announceAccessChange(projectId, added.userId);
    return added;
  } catch (err) {
    if (isUniqueViolation(err)) throw new DataError("conflict", `${input.email} is already a member of this project`);
    throw err;
  }
}

export async function updateProjectMemberRole(projectId: string, userId: string, role: ProjectRole): Promise<void> {
  const [updated] = await db
    .update(projectMembers)
    .set({ role })
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .returning({ id: projectMembers.id });
  if (!updated) throw new DataError("not_found", "Not a member of this project");
  announceAccessChange(projectId, userId);
}

export async function removeProjectMember(projectId: string, userId: string): Promise<boolean> {
  const left = await db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
      .returning({ id: projectMembers.id });
    if (!removed) return false;
    const [person] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
    if (person) await cancelInvitesFor({ email: person.email, projectId }, tx);
    return true;
  });
  if (left) announceAccessChange(projectId, userId);
  return left;
}

/** Everyone who can hold a task in the agency: staff, plus each member of any of its projects. */
export async function listAgencyPeople(
  agencyId: string,
  projectIds?: string[],
): Promise<{ agencyTeam: Person[]; clients: Person[] }> {
  const projectScope = projectIds
    ? projectIds.length > 0
      ? inArray(projects.id, projectIds)
      : sql`false`
    : eq(projects.agencyId, agencyId);
  const [staff, projectRows] = await Promise.all([
    db
      .select({ ...publicUserColumns, agencyRole: agencyMembers.role })
      .from(agencyMembers)
      .innerJoin(users, eq(agencyMembers.userId, users.id))
      .where(and(eq(agencyMembers.agencyId, agencyId), liveUser)),
    db
      .select({ ...publicUserColumns, projectRole: projectMembers.role })
      .from(projectMembers)
      .innerJoin(projects, eq(projectMembers.projectId, projects.id))
      .innerJoin(users, eq(projectMembers.userId, users.id))
      .where(and(projectScope, liveUser)),
  ]);

  const people = new Map<string, Person>();
  for (const { agencyRole, ...user } of staff) {
    people.set(user.id, { ...user, role: effectiveRole({ agencyRole, projectRole: null })! });
  }
  // Someone on several projects is listed once, under the widest role held.
  for (const { projectRole, ...user } of projectRows) {
    const known = people.get(user.id);
    if (!known || (known.role === "client" && projectRole !== "client")) {
      people.set(user.id, { ...user, role: effectiveRole({ agencyRole: null, projectRole })! });
    }
  }

  const sorted = [...people.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return {
    agencyTeam: sorted.filter((p) => p.role !== "client"),
    clients: sorted.filter((p) => p.role === "client"),
  };
}
