import type { NextResponse } from "next/server";
import { getSessionTokenFromRequest, verifySessionToken, type SessionPayload } from "@/lib/auth";
import { resolveAgencyAccess, resolveProjectAccess, type AgencyAccess, type ProjectAccess } from "@/lib/data/access";
import { getTask } from "@/lib/data/tasks";
import { jsonError } from "@/lib/http";
import { isAgencyStaff, seesSessions } from "@/lib/permissions";
import { uuidSchema } from "@/lib/schemas/common";
import type { Task } from "@/db/schema";

/** Either the resolved context or a ready-made error response, never both. */
export type AuthResult<T> = (T & { error?: never }) | ({ [K in keyof T]?: never } & { error: NextResponse });

type WithSession<T> = T & { session: SessionPayload };

/** The signed-in user behind a route handler request, or a 401 to return as-is. */
export async function requireAuth(request: Request): Promise<AuthResult<{ session: SessionPayload }>> {
  const token = getSessionTokenFromRequest(request);
  const session = token ? await verifySessionToken(token) : null;
  if (!session) return { error: jsonError(401, "Unauthorized") };
  return { session };
}

/**
 * Anyone who can see the agency: staff, or a member of one of its projects.
 * Strangers get 404 so agency slugs are not enumerable.
 */
export async function requireAgencyAccess(
  request: Request,
  agencySlug: string,
): Promise<AuthResult<WithSession<AgencyAccess>>> {
  const auth = await requireAuth(request);
  if (auth.error) return auth;
  const access = await resolveAgencyAccess(auth.session.userId, agencySlug);
  if (!access) return { error: jsonError(404, "Agency not found") };
  return { session: auth.session, ...access };
}

/** Agency staff only (owner or member); project-only people get 403. */
export async function requireAgencyMember(
  request: Request,
  agencySlug: string,
): Promise<AuthResult<WithSession<AgencyAccess>>> {
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access;
  if (!isAgencyStaff(access.agencyRole)) return { error: jsonError(403, "Forbidden") };
  return access;
}

export async function requireAgencyOwner(
  request: Request,
  agencySlug: string,
): Promise<AuthResult<WithSession<AgencyAccess>>> {
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access;
  if (access.agencyRole !== "owner") return { error: jsonError(403, "Forbidden") };
  return access;
}

const projectNotFound = () => jsonError(404, "Project not found");

/** A project the caller can open, with their effective role on it; 404 otherwise. */
export async function requireProjectAccess(
  request: Request,
  agencySlug: string,
  projectSlug: string,
): Promise<AuthResult<WithSession<ProjectAccess>>> {
  const auth = await requireAuth(request);
  if (auth.error) return auth;
  const access = await resolveProjectAccess(auth.session.userId, agencySlug, projectSlug);
  if (!access) return { error: projectNotFound() };
  return { session: auth.session, ...access };
}

export async function requireSessionsAccess(
  request: Request,
  agencySlug: string,
  projectSlug: string,
): Promise<AuthResult<WithSession<ProjectAccess>>> {
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error || seesSessions(access.role)) return access;
  return { error: projectNotFound() };
}

/** A live task inside a project the caller can open: 400 for a malformed id, 404 when not there. */
export async function requireTaskAccess(
  request: Request,
  agencySlug: string,
  projectSlug: string,
  taskId: string,
): Promise<AuthResult<WithSession<ProjectAccess> & { task: Task }>> {
  if (!uuidSchema.safeParse(taskId).success) return { error: jsonError(400, "Invalid task id") };
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access;
  const task = await getTask(access.project.id, taskId);
  if (!task) return { error: jsonError(404, "Task not found") };
  return { ...access, task };
}
