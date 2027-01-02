/**
 * Permission matrix (spec §2), importable from server and client code.
 * No Next.js request APIs, no database, no auth: callers resolve the roles
 * from the membership tables and pass them in.
 */

import type { AgencyRole, ProjectRole, TaskStatus } from "@/db/schema";

/**
 * A user's role for one request, collapsed from their agency and project
 * memberships. `owner`/`member` are agency staff and see every project;
 * `manager`/`contributor`/`client` come from project membership alone.
 */
export type EffectiveRole = "owner" | "manager" | "member" | "contributor" | "client";

export function effectiveRole(memberships: {
  agencyRole?: AgencyRole | null;
  projectRole?: ProjectRole | null;
}): EffectiveRole | null {
  const { agencyRole = null, projectRole = null } = memberships;
  if (agencyRole === "owner") return "owner";
  // Agency membership is the floor; a project role can only lift it.
  if (agencyRole === "member") return projectRole === "manager" ? "manager" : "member";
  return projectRole;
}

const EFFECTIVE_ROLES: readonly EffectiveRole[] = ["owner", "manager", "member", "contributor", "client"];

/** Loosely typed on purpose: callers may hold `null` or stale data; anything unknown is denied. */
type Role = EffectiveRole | null | undefined;

const isEffectiveRole = (role: unknown): role is EffectiveRole =>
  typeof role === "string" && (EFFECTIVE_ROLES as readonly string[]).includes(role);

const roleIn = (allowed: readonly EffectiveRole[]) => (role: Role) =>
  isEffectiveRole(role) && allowed.includes(role);

/** Agency owners and members: implicit access to every project and agency-wide views. */
export const isAgencyStaff = roleIn(["owner", "member"]);

export const canCreateProject = roleIn(["owner"]);
export const canManageAgency = roleIn(["owner"]);
export const canManageProjectMembers = roleIn(["owner", "manager"]);
/** Rename, describe or archive a project. */
export const canEditProject = roleIn(["owner", "manager"]);
export const canManageRepositories = roleIn(["owner", "manager"]);
export const canManageFeatures = roleIn(["owner", "manager"]);
export const seesSessions = roleIn(["owner", "manager", "member", "contributor"]);
export const canEndSession = roleIn(["owner", "manager", "member"]);
export const canTakeOverSession = roleIn(["owner", "manager"]);
/** Deleting a project is irreversible: agency owners only. */
export const canDeleteProject = roleIn(["owner"]);
export const canViewDashboard = roleIn(["owner", "manager", "member"]);
export const canDeleteTask = roleIn(["owner", "manager", "member"]);
export const canChangeStatus = roleIn(["owner", "manager", "member", "contributor"]);
export const canReorder = canChangeStatus;
/** Clients create into the backlog only; everyone else chooses. */
export function allowedCreateStatus(role: Role, requested: TaskStatus | undefined): TaskStatus {
  if (!isEffectiveRole(role) || role === "client") return "backlog";
  return requested ?? "backlog";
}

export const canCreateInColumn = (role: Role, status: TaskStatus): boolean => allowedCreateStatus(role, status) === status;

/** Clients edit only their own backlog tasks; every other role edits any task. */
export function canEditTask(
  role: Role,
  userId: string,
  task: { createdBy: string | null; status: string },
): boolean {
  if (!isEffectiveRole(role)) return false;
  if (role !== "client") return true;
  return task.status === "backlog" && task.createdBy !== null && task.createdBy === userId;
}

export const canDeleteAttachment = canEditTask;

/** Fields a client may change on their own backlog tasks. */
export const CLIENT_EDITABLE_FIELDS = [
  "title",
  "description",
  "repositoryId",
  "featureId",
  "priority",
  "assignedTo",
  "reviewerId",
  "team",
  "dueDate",
] as const;

/** Returns null when a client update touches a field they may not change. */
export function filterClientUpdates(
  updates: Record<string, unknown>,
): Record<string, unknown> | null {
  const forbidden = Object.keys(updates).filter(
    (key) => !(CLIENT_EDITABLE_FIELDS as readonly string[]).includes(key),
  );
  return forbidden.length > 0 ? null : updates;
}

/** Everyone manages their own keys; clients only when the agency allows it. */
export function canManageApiKeys(role: Role, allowClientApiKeys: boolean): boolean {
  if (!isEffectiveRole(role)) return false;
  return role !== "client" || allowClientApiKeys;
}

const PROJECT_ROLE_RANK: Record<ProjectRole, number> = { manager: 3, contributor: 2, client: 1 };

/**
 * One role for a person across a whole agency, for features that are not tied to a
 * project (API keys, chat): staff keep their agency role; everyone else gets the
 * strongest role they hold on any project of the agency.
 */
export function agencyWideRole(memberships: {
  agencyRole: AgencyRole | null;
  projectRoles: Record<string, ProjectRole>;
}): EffectiveRole | null {
  if (memberships.agencyRole !== null) return memberships.agencyRole;
  const roles = Object.values(memberships.projectRoles);
  if (roles.length === 0) return null;
  return roles.reduce((best, role) => (PROJECT_ROLE_RANK[role] > PROJECT_ROLE_RANK[best] ? role : best));
}
