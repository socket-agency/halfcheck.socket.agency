import { describe, expect, it } from "vitest";
import { POST as createTaskRoute } from "@/app/api/[agencySlug]/[projectSlug]/tasks/route";
import { PATCH as patchTask } from "@/app/api/[agencySlug]/[projectSlug]/tasks/[id]/route";
import { GET as listRoute, POST as createRoute } from "@/app/api/[agencySlug]/[projectSlug]/repositories/route";
import { DELETE as deleteRoute, PATCH as patchRoute } from "@/app/api/[agencySlug]/[projectSlug]/repositories/[repositoryId]/route";
import { listRepositories } from "@/lib/data/repositories";
import { addProjectMember, createProject, createRepository, createTask, createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
type Person = Workspace["owner"];

const UNKNOWN_ID = "00000000-0000-4000-a000-000000000000";
const params = (ws: Workspace) => ({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug });

const list = async (ws: Workspace, user: Person) =>
  listRoute(jsonRequest("/x", { cookie: await cookieFor(user) }), { params: Promise.resolve(params(ws)) });
const create = async (ws: Workspace, user: Person, body: unknown) =>
  createRoute(jsonRequest("/x", { method: "POST", cookie: await cookieFor(user), body }), { params: Promise.resolve(params(ws)) });
const patch = async (ws: Workspace, user: Person, repositoryId: string, body: unknown) =>
  patchRoute(jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(user), body }), { params: Promise.resolve({ ...params(ws), repositoryId }) });
const remove = async (ws: Workspace, user: Person, repositoryId: string) =>
  deleteRoute(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(user) }), { params: Promise.resolve({ ...params(ws), repositoryId }) });

describe("GET /api/[agencySlug]/[projectSlug]/repositories", () => {
  it("lists the repositories for everyone on the project, clients included", async () => {
    const ws = await createWorkspace();
    const api = await createRepository(ws.project.id, { name: "API", remote: "github.com/Org/api" });
    for (const person of [ws.owner, ws.member, ws.client]) {
      const response = await list(ws, person);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        repositories: [expect.objectContaining({ id: api.id, projectId: ws.project.id, name: "API", remote: "github.com/Org/api" })],
      });
    }
  });

  it("answers 404 to a stranger and 401 without a session", async () => {
    const ws = await createWorkspace();
    expect((await list(ws, ws.outsider)).status).toBe(404);
    expect((await listRoute(jsonRequest("/x"), { params: Promise.resolve(params(ws)) })).status).toBe(401);
  });
});

describe("POST /api/[agencySlug]/[projectSlug]/repositories", () => {
  it("adds a repository for an owner and for a manager of the project", async () => {
    const ws = await createWorkspace();
    const manager = await createUser();
    await addProjectMember(ws.project.id, manager.id, "manager");

    const response = await create(ws, ws.owner, { name: " API ", remote: "git@github.com:Org/api.git" });
    expect(response.status).toBe(201);
    expect((await response.json()).repository).toMatchObject({ projectId: ws.project.id, name: "API", remote: "github.com/Org/api" });
    expect((await create(ws, manager, { name: "Web" })).status).toBe(201);
  });

  it("rejects a bad body, a local path and a duplicate", async () => {
    const ws = await createWorkspace();
    await createRepository(ws.project.id, { name: "API" });
    expect((await create(ws, ws.owner, { name: " " })).status).toBe(400);
    expect((await create(ws, ws.owner, "{")).status).toBe(400);
    expect((await create(ws, ws.owner, { name: "Web", remote: "/Users/me/code/web" })).status).toBe(400);
    expect((await create(ws, ws.owner, { name: "api" })).status).toBe(409);
  });
});

describe("a refused repository", () => {
  it("says why a name is refused, and names the field", async () => {
    const ws = await createWorkspace();
    const api = await createRepository(ws.project.id);
    for (const response of [await create(ws, ws.owner, { name: "General" }), await patch(ws, ws.owner, api.id, { name: "general" })]) {
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: expect.stringContaining("General"), details: { field: "name" } });
    }
  });

  it("says which field is wrong, and why", async () => {
    const ws = await createWorkspace();
    await createRepository(ws.project.id, { name: "API", remote: "github.com/Org/api" });
    const web = await createRepository(ws.project.id, { name: "Web" });
    const takenName = { error: "This project already has a repository with this name", details: { field: "name" } };
    const takenRemote = { error: "Another repository of this project already has this remote", details: { field: "remote" } };

    expect(await (await create(ws, ws.owner, { name: "api" })).json()).toEqual(takenName);
    expect(await (await create(ws, ws.owner, { name: "Backend", remote: "git@github.com:Org/api.git" })).json()).toEqual(takenRemote);
    expect(await (await patch(ws, ws.owner, web.id, { name: "API" })).json()).toEqual(takenName);
    expect(await (await patch(ws, ws.owner, web.id, { remote: "github.com/Org/api" })).json()).toEqual(takenRemote);
    expect(await (await patch(ws, ws.owner, web.id, { remote: "/Users/me/web" })).json()).toMatchObject({ details: { field: "remote" } });
  });
});

describe("PATCH and DELETE /api/[agencySlug]/[projectSlug]/repositories/[repositoryId]", () => {
  it("rename a repository, and delete it", async () => {
    const ws = await createWorkspace();
    const api = await createRepository(ws.project.id, { name: "API", remote: "github.com/Org/api" });
    const renamed = await patch(ws, ws.owner, api.id, { name: "Backend" });
    expect(renamed.status).toBe(200);
    expect((await renamed.json()).repository).toMatchObject({ id: api.id, name: "Backend", remote: "github.com/Org/api" });

    const deleted = await remove(ws, ws.owner, api.id);
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ success: true });
    expect((await remove(ws, ws.owner, api.id)).status).toBe(404);
  });

  it("reject a malformed id, a bad body, a duplicate and a repository of another project", async () => {
    const ws = await createWorkspace();
    const api = await createRepository(ws.project.id, { name: "API" });
    await createRepository(ws.project.id, { name: "Web" });
    const foreign = await createRepository((await createProject(ws.agency.id)).id);
    expect((await patch(ws, ws.owner, "nope", { name: "x" })).status).toBe(400);
    expect((await remove(ws, ws.owner, "nope")).status).toBe(400);
    expect((await patch(ws, ws.owner, api.id, { name: "" })).status).toBe(400);
    expect((await patch(ws, ws.owner, api.id, { name: "web" })).status).toBe(409);
    expect((await patch(ws, ws.owner, foreign.id, { name: "x" })).status).toBe(404);
    expect((await patch(ws, ws.owner, UNKNOWN_ID, { name: "x" })).status).toBe(404);
    expect((await remove(ws, ws.owner, foreign.id)).status).toBe(404);
  });
});

describe("who may change the repositories of a project", () => {
  it("refuses people without the right with 403 and strangers with 404, and changes nothing", async () => {
    const ws = await createWorkspace();
    const api = await createRepository(ws.project.id, { name: "API" });
    for (const [person, status] of [[ws.member, 403], [ws.client, 403], [ws.outsider, 404]] as const) {
      expect((await create(ws, person, { name: "Web" })).status).toBe(status);
      expect((await patch(ws, person, api.id, { name: "Web" })).status).toBe(status);
      expect((await remove(ws, person, api.id)).status).toBe(status);
    }
    expect((await listRepositories(ws.project.id)).map((repository) => repository.name)).toEqual(["API"]);
  });
});

describe("the repository of a task over the REST routes", () => {
  it("is refused when it belongs to another project", async () => {
    const ws = await createWorkspace();
    const foreign = await createRepository((await createProject(ws.agency.id)).id);
    const task = await createTask(ws.project.id);
    const cookie = await cookieFor(ws.owner);
    const created = await createTaskRoute(jsonRequest("/x", { method: "POST", cookie, body: { title: "x", repositoryId: foreign.id } }), { params: Promise.resolve(params(ws)) });
    expect(created.status).toBe(400);
    const patched = await patchTask(jsonRequest("/x", { method: "PATCH", cookie, body: { repositoryId: foreign.id } }), { params: Promise.resolve({ ...params(ws), id: task.id }) });
    expect(patched.status).toBe(400);
  });
});
