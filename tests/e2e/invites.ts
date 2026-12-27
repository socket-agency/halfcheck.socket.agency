import { createHash, randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "@/db/schema";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Stores an invite straight in the E2E database and returns its link path.
 * The suite runs without outbound email, so no test can receive a real invite.
 */
export async function seedProjectInvite(input: {
  email: string;
  agencySlug: string;
  projectSlug: string;
  role: schema.ProjectRole;
}): Promise<string> {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("DATABASE_URL_TEST is not set");
  const db = drizzle({ client: neon(url), schema });

  const [project] = await db
    .select({ id: schema.projects.id, agencyId: schema.projects.agencyId })
    .from(schema.projects)
    .innerJoin(schema.agencies, eq(schema.projects.agencyId, schema.agencies.id))
    .where(and(eq(schema.agencies.slug, input.agencySlug), eq(schema.projects.slug, input.projectSlug)))
    .limit(1);
  if (!project) throw new Error(`No project ${input.agencySlug}/${input.projectSlug} in the E2E database`);

  const [owner] = await db
    .select({ userId: schema.agencyMembers.userId })
    .from(schema.agencyMembers)
    .where(and(eq(schema.agencyMembers.agencyId, project.agencyId), eq(schema.agencyMembers.role, "owner")))
    .limit(1);

  const token = randomBytes(32).toString("base64url");
  await db.insert(schema.invites).values({
    email: input.email,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    agencyId: project.agencyId,
    projectId: project.id,
    role: input.role,
    invitedBy: owner.userId,
    expiresAt: new Date(Date.now() + WEEK_MS),
  });
  return `/invite/${token}`;
}
