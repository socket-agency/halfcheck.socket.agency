import { and, asc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { agencies, agencyMembers, projectMembers, projects, users, type AgencyRole } from "@/db/schema";
import { isUniqueViolation } from "@/lib/http";
import type { CreateAgencyInput, UpdateAgencyInput } from "@/lib/schemas/agency";
import { announceChange } from "./announce";
import { DataError } from "./errors";
import { agencyRoleOf, definedEntries, safeAgencyColumns, type SafeAgency } from "./shared";

export type AccessibleAgency = SafeAgency & { agencyRole: AgencyRole | null };

/** Agencies the user can open: via agency membership or via any project of theirs. */
export async function listAccessibleAgencies(userId: string): Promise<AccessibleAgency[]> {
  const viaProjects = db
    .select({ agencyId: projects.agencyId })
    .from(projectMembers)
    .innerJoin(projects, eq(projectMembers.projectId, projects.id))
    .where(eq(projectMembers.userId, userId));

  const rows = await db
    .select({ ...safeAgencyColumns, agencyRole: agencyMembers.role })
    .from(agencies)
    .leftJoin(
      agencyMembers,
      and(eq(agencyMembers.agencyId, agencies.id), eq(agencyMembers.userId, userId)),
    )
    .where(or(eq(agencyMembers.userId, userId), inArray(agencies.id, viaProjects)))
    .orderBy(asc(agencies.name), asc(agencies.id));

  return rows.map((row) => ({ ...row, agencyRole: row.agencyRole ?? null }));
}

export async function getAgencyBySlug(slug: string): Promise<SafeAgency | null> {
  const [agency] = await db.select(safeAgencyColumns).from(agencies).where(eq(agencies.slug, slug)).limit(1);
  return agency ?? null;
}

export async function createAgencyWithOwner(
  input: CreateAgencyInput,
  ownerId: string,
): Promise<SafeAgency> {
  try {
    return await db.transaction(async (tx) => {
      const [agency] = await tx.insert(agencies).values(input).returning(safeAgencyColumns);
      await tx.insert(agencyMembers).values({ agencyId: agency.id, userId: ownerId, role: "owner" });
      return agency;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DataError("conflict", `The slug "${input.slug}" is already taken`);
    throw err;
  }
}

export async function updateAgency(agencyId: string, input: UpdateAgencyInput): Promise<SafeAgency | null> {
  const changes = definedEntries(input);
  if (Object.keys(changes).length === 0) {
    const [agency] = await db.select(safeAgencyColumns).from(agencies).where(eq(agencies.id, agencyId)).limit(1);
    return agency ?? null;
  }
  const [agency] = await db
    .update(agencies)
    .set(changes)
    .where(eq(agencies.id, agencyId))
    .returning(safeAgencyColumns);
  if (agency) announceChange({ agencyId, kind: "structure" });
  return agency ?? null;
}

export async function setLastActiveAgency(userId: string, agencyId: string): Promise<void> {
  await db.update(users).set({ lastActiveAgencyId: agencyId }).where(eq(users.id, userId));
}

/** Where `/` sends a logged-in user. */
export async function resolveLandingPath(userId: string): Promise<string> {
  const accessible = await listAccessibleAgencies(userId);
  if (accessible.length === 0) return "/agencies";
  if (accessible.length === 1) return `/${accessible[0].slug}`;

  const [user] = await db
    .select({ lastActiveAgencyId: users.lastActiveAgencyId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const last = accessible.find((agency) => agency.id === user?.lastActiveAgencyId);
  return last ? `/${last.slug}` : "/agencies";
}

export { agencyRoleOf };

export async function getAgencyById(id: string): Promise<SafeAgency | null> {
  const [agency] = await db.select(safeAgencyColumns).from(agencies).where(eq(agencies.id, id)).limit(1);
  return agency ?? null;
}
