import { describe, expect, it } from "vitest";
import { GET as dashboard } from "@/app/api/[agencySlug]/dashboard/route";
import { GET as workspace } from "@/app/api/[agencySlug]/workspace/route";
import type { User } from "@/db/schema";
import { addProjectMember, createFeature, createProject, createRepository, createSession, createTask, createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
type Route = typeof workspace;

const ask = async (route: Route, ws: Workspace, user?: User) =>
  route(jsonRequest("/x", user ? { cookie: await cookieFor(user) } : {}), {
    params: Promise.resolve({ agencySlug: ws.agency.slug }),
  });

describe("GET /api/[agencySlug]/workspace", () => {
  it("gives the sidebar the projects that the caller may open, with their repositories and features", async () => {
    const ws = await createWorkspace();
    const hidden = await createProject(ws.agency.id, { name: "Hidden" });
    const repository = await createRepository(ws.project.id, { name: "Web", remote: "github.com/org/web" });
    const feature = await createFeature(ws.project.id, { name: "Checkout", finishedAt: new Date() });

    await createSession(ws.project.id, ws.owner.id);

    const response = await ask(workspace, ws, ws.client);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      agency: { id: ws.agency.id, name: ws.agency.name, slug: ws.agency.slug, allowClientApiKeys: ws.agency.allowClientApiKeys },
      agencyRole: null,
      role: "client",
      projects: [
        {
          id: ws.project.id,
          name: ws.project.name,
          slug: ws.project.slug,
          status: "active",
          role: "client",
          repositories: [{ id: repository.id, name: "Web", color: expect.any(String) }],
          features: [{ id: feature.id, name: "Checkout", color: expect.any(String), finished: true }],
          sessions: [],
        },
      ],
      agencies: [{ id: ws.agency.id, name: ws.agency.name, slug: ws.agency.slug, agencyRole: null }],
    });
    const seenByStaff = await (await ask(workspace, ws, ws.member)).json();
    expect(seenByStaff.projects.map((project: { id: string }) => project.id)).toContain(hidden.id);
  });

  it("gives everyone but a client the sessions of a project, without what the board does not show", async () => {
    const ws = await createWorkspace();
    const session = await createSession(ws.project.id, ws.owner.id, { name: "Search", host: "laptop", directory: "/repos/app" });
    const { projects } = await (await ask(workspace, ws, ws.member)).json();
    expect(projects[0].sessions).toEqual([
      { id: session.id, name: "Search", state: "running", repositoryId: null, resumeCommand: null, lastSeenAt: session.lastSeenAt.toISOString(), endedAt: null },
    ]);
  });
});

describe("GET /api/[agencySlug]/dashboard", () => {
  it("counts every project for staff, and only their own projects for a manager from outside the team", async () => {
    const ws = await createWorkspace();
    const hidden = await createProject(ws.agency.id);
    const manager = await createUser();
    await addProjectMember(ws.project.id, manager.id, "manager");
    await createTask(ws.project.id, { status: "done" });
    await createTask(hidden.id);

    expect(await (await ask(dashboard, ws, ws.member)).json()).toMatchObject({ total: 2, done: 1 });
    const seenByManager = await (await ask(dashboard, ws, manager)).json();
    expect(seenByManager).toMatchObject({ total: 1, done: 1, byProject: [{ id: ws.project.id }] });
    expect(JSON.stringify(seenByManager)).not.toContain(hidden.id);
  });

  it("refuses a client, as the page does", async () => {
    const ws = await createWorkspace();
    expect((await ask(dashboard, ws, ws.client)).status).toBe(403);
  });
});

describe.each([
  ["workspace", workspace],
  ["dashboard", dashboard],
])("GET /api/[agencySlug]/%s", (_, route) => {
  it("does not tell a stranger that the agency exists", async () => {
    const ws = await createWorkspace();
    expect((await ask(route, ws)).status).toBe(401);
    expect((await ask(route, ws, ws.outsider)).status).toBe(404);
  });
});
