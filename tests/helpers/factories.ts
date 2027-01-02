import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  agencies,
  agencyMembers,
  agentSessions,
  features,
  projectMembers,
  projects,
  repositories,
  tasks,
  users,
  type Agency,
  type AgencyRole,
  type AgentSession,
  type Feature,
  type NewAgency,
  type NewAgentSession,
  type NewFeature,
  type NewProject,
  type NewRepository,
  type NewTask,
  type NewUser,
  type Project,
  type ProjectRole,
  type Repository,
  type Task,
  type User,
} from "@/db/schema";

// Row factories for integration tests. They write straight to the (PGlite)
// database so tests set up state without going through the code under test.

let counter = 0;
const next = () => ++counter;

export async function createUser(overrides: Partial<NewUser> = {}): Promise<User> {
  const n = next();
  const [user] = await db
    .insert(users)
    .values({ name: `User ${n}`, email: `user${n}@x.test`, password: "not-a-real-hash", ...overrides })
    .returning();
  return user;
}

export async function createAgency(overrides: Partial<NewAgency> = {}): Promise<Agency> {
  const n = next();
  const [agency] = await db
    .insert(agencies)
    .values({ name: `Agency ${n}`, slug: `agency-${n}`, ...overrides })
    .returning();
  return agency;
}

export async function addAgencyMember(
  agencyId: string,
  userId: string,
  role: AgencyRole = "member",
): Promise<void> {
  await db.insert(agencyMembers).values({ agencyId, userId, role });
}

export async function createProject(
  agencyId: string,
  overrides: Partial<NewProject> = {},
): Promise<Project> {
  const n = next();
  const [project] = await db
    .insert(projects)
    .values({ agencyId, name: `Project ${n}`, slug: `project-${n}`, ...overrides })
    .returning();
  return project;
}

export async function addProjectMember(
  projectId: string,
  userId: string,
  role: ProjectRole = "client",
): Promise<void> {
  await db.insert(projectMembers).values({ projectId, userId, role });
}

export async function createRepository(
  projectId: string,
  overrides: Partial<NewRepository> = {},
): Promise<Repository> {
  const n = next();
  const [repository] = await db
    .insert(repositories)
    .values({ projectId, name: `Repository ${n}`, position: n, ...overrides })
    .returning();
  return repository;
}

export async function createFeature(
  projectId: string,
  overrides: Partial<NewFeature> = {},
): Promise<Feature> {
  const n = next();
  const [feature] = await db
    .insert(features)
    .values({ projectId, name: `Feature ${n}`, position: n, ...overrides })
    .returning();
  return feature;
}

export async function createSession(
  projectId: string,
  startedBy: string,
  overrides: Partial<NewAgentSession> = {},
): Promise<AgentSession> {
  const n = next();
  const [session] = await db
    .insert(agentSessions)
    .values({ projectId, startedBy, name: `Session ${n}`, ...overrides })
    .returning();
  return session;
}

export async function createTask(
  projectId: string,
  overrides: Partial<NewTask> = {},
): Promise<Task> {
  const n = next();
  const [task] = await db
    .insert(tasks)
    .values({ projectId, title: `Task ${n}`, position: n * 1000, sessionSince: overrides.sessionId ? sql`now()` : null, ...overrides })
    .returning();
  return task;
}

/**
 * A complete tenant: an agency with an owner and a member, one project where
 * the owner manages, the member contributes and a client is a client, plus an
 * outsider who belongs to nothing.
 */
export async function createWorkspace() {
  const agency = await createAgency();
  const [owner, member, client, outsider] = await Promise.all([
    createUser({ name: "Owner" }),
    createUser({ name: "Member" }),
    createUser({ name: "Client" }),
    createUser({ name: "Outsider" }),
  ]);
  await addAgencyMember(agency.id, owner.id, "owner");
  await addAgencyMember(agency.id, member.id, "member");
  const project = await createProject(agency.id);
  await addProjectMember(project.id, owner.id, "manager");
  await addProjectMember(project.id, member.id, "contributor");
  await addProjectMember(project.id, client.id, "client");
  return { agency, project, owner, member, client, outsider };
}
