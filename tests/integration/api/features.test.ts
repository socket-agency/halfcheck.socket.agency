import { describe, expect, it } from "vitest";
import { GET as listRoute, POST as createRoute } from "@/app/api/[agencySlug]/[projectSlug]/features/route";
import { DELETE as deleteRoute, PATCH as patchRoute } from "@/app/api/[agencySlug]/[projectSlug]/features/[featureId]/route";
import { listFeatures } from "@/lib/data/features";
import { addProjectMember, createFeature, createProject, createUser, createWorkspace } from "../../helpers/factories";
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
const patch = async (ws: Workspace, user: Person, featureId: string, body: unknown) =>
  patchRoute(jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(user), body }), { params: Promise.resolve({ ...params(ws), featureId }) });
const remove = async (ws: Workspace, user: Person, featureId: string) =>
  deleteRoute(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(user) }), { params: Promise.resolve({ ...params(ws), featureId }) });

describe("GET /api/[agencySlug]/[projectSlug]/features", () => {
  it("lists the features for everyone on the project, clients included", async () => {
    const ws = await createWorkspace();
    const login = await createFeature(ws.project.id, { name: "Login" });
    for (const person of [ws.owner, ws.member, ws.client]) {
      const response = await list(ws, person);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        features: [expect.objectContaining({ id: login.id, projectId: ws.project.id, name: "Login", finishedAt: null })],
      });
    }
  });

  it("answers 404 to a stranger and 401 without a session", async () => {
    const ws = await createWorkspace();
    expect((await list(ws, ws.outsider)).status).toBe(404);
    expect((await listRoute(jsonRequest("/x"), { params: Promise.resolve(params(ws)) })).status).toBe(401);
  });
});

describe("POST /api/[agencySlug]/[projectSlug]/features", () => {
  it("adds a feature for an owner and for a manager of the project", async () => {
    const ws = await createWorkspace();
    const manager = await createUser();
    await addProjectMember(ws.project.id, manager.id, "manager");

    const response = await create(ws, ws.owner, { name: " Login " });
    expect(response.status).toBe(201);
    expect((await response.json()).feature).toMatchObject({ projectId: ws.project.id, name: "Login", finishedAt: null });
    expect((await create(ws, manager, { name: "Search" })).status).toBe(201);
  });

  it("rejects a bad body and a duplicate", async () => {
    const ws = await createWorkspace();
    await createFeature(ws.project.id, { name: "Login" });
    expect((await create(ws, ws.owner, { name: " " })).status).toBe(400);
    expect((await create(ws, ws.owner, "{")).status).toBe(400);
    expect((await create(ws, ws.owner, { name: "login" })).status).toBe(409);
  });
});

describe("a refused feature", () => {
  it("says why a name is refused, and names the field", async () => {
    const ws = await createWorkspace();
    const login = await createFeature(ws.project.id, { name: "Login" });
    const search = await createFeature(ws.project.id, { name: "Search" });
    for (const response of [await create(ws, ws.owner, { name: "No feature" }), await patch(ws, ws.owner, login.id, { name: "no feature" })]) {
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: expect.stringContaining("No feature"), details: { field: "name" } });
    }
    const takenName = { error: "This project already has a feature with this name", details: { field: "name" } };
    expect(await (await create(ws, ws.owner, { name: "login" })).json()).toEqual(takenName);
    expect(await (await patch(ws, ws.owner, search.id, { name: "LOGIN" })).json()).toEqual(takenName);
  });
});

describe("PATCH and DELETE /api/[agencySlug]/[projectSlug]/features/[featureId]", () => {
  it("rename, finish and reopen a feature, and delete it", async () => {
    const ws = await createWorkspace();
    const login = await createFeature(ws.project.id, { name: "Login" });
    const renamed = await patch(ws, ws.owner, login.id, { name: "Sign-in" });
    expect(renamed.status).toBe(200);
    expect((await renamed.json()).feature).toMatchObject({ id: login.id, name: "Sign-in", finishedAt: null });
    expect((await (await patch(ws, ws.owner, login.id, { finished: true })).json()).feature).toMatchObject({ name: "Sign-in", finishedAt: expect.any(String) });
    expect((await (await patch(ws, ws.owner, login.id, { finished: false })).json()).feature).toMatchObject({ finishedAt: null });

    const deleted = await remove(ws, ws.owner, login.id);
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ success: true });
    expect((await remove(ws, ws.owner, login.id)).status).toBe(404);
  });

  it("reject a malformed id, a bad body, a duplicate and a feature of another project", async () => {
    const ws = await createWorkspace();
    const login = await createFeature(ws.project.id, { name: "Login" });
    await createFeature(ws.project.id, { name: "Search" });
    const foreign = await createFeature((await createProject(ws.agency.id)).id);
    expect((await patch(ws, ws.owner, "nope", { name: "x" })).status).toBe(400);
    expect((await remove(ws, ws.owner, "nope")).status).toBe(400);
    expect((await patch(ws, ws.owner, login.id, { name: "" })).status).toBe(400);
    expect((await patch(ws, ws.owner, login.id, { finished: "yes" })).status).toBe(400);
    expect((await patch(ws, ws.owner, login.id, { name: "search" })).status).toBe(409);
    expect((await patch(ws, ws.owner, foreign.id, { name: "x" })).status).toBe(404);
    expect((await patch(ws, ws.owner, UNKNOWN_ID, { name: "x" })).status).toBe(404);
    expect((await remove(ws, ws.owner, foreign.id)).status).toBe(404);
  });
});

describe("who may change the features of a project", () => {
  it("refuses people without the right with 403 and strangers with 404, and changes nothing", async () => {
    const ws = await createWorkspace();
    const login = await createFeature(ws.project.id, { name: "Login" });
    for (const [person, status] of [[ws.member, 403], [ws.client, 403], [ws.outsider, 404]] as const) {
      expect((await create(ws, person, { name: "Search" })).status).toBe(status);
      expect((await patch(ws, person, login.id, { finished: true })).status).toBe(status);
      expect((await remove(ws, person, login.id)).status).toBe(status);
    }
    expect(await listFeatures(ws.project.id)).toEqual([expect.objectContaining({ name: "Login", finishedAt: null })]);
  });
});
