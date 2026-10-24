import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { del } from "@vercel/blob";
import { db } from "@/db";
import { attachments, projectMembers, projects, tasks } from "@/db/schema";
import { GET as listProjects, POST as createProject } from "@/app/api/[agencySlug]/projects/route";
import { DELETE as deleteProject, GET as getProject, PATCH as patchProject } from "@/app/api/[agencySlug]/projects/[projectSlug]/route";
import { createProject as seedProject, createTask, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

const agencyParams = (agencySlug: string) => ({ params: Promise.resolve({ agencySlug }) });
const projectParams = (agencySlug: string, projectSlug: string) => ({ params: Promise.resolve({ agencySlug, projectSlug }) });

describe("GET /api/[agencySlug]/projects", () => {
  it("lists the projects the caller can see with their role", async () => {
    const ws = await createWorkspace();
    await seedProject(ws.agency.id, { name: "Hidden" });
    const asClient = await listProjects(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), agencyParams(ws.agency.slug));
    expect(asClient.status).toBe(200);
    expect((await asClient.json()).projects).toEqual([expect.objectContaining({ id: ws.project.id, role: "client" })]);
    const asOwner = await listProjects(jsonRequest("/x", { cookie: await cookieFor(ws.owner) }), agencyParams(ws.agency.slug));
    expect((await asOwner.json()).projects).toHaveLength(2);
    expect((await listProjects(jsonRequest("/x", { cookie: await cookieFor(ws.outsider) }), agencyParams(ws.agency.slug))).status).toBe(404);
  });
});

describe("POST /api/[agencySlug]/projects", () => {
  it("lets the owner create a project and makes them its manager", async () => {
    const ws = await createWorkspace();
    const response = await createProject(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { name: "Site", slug: "site", description: "  A site " } }),
      agencyParams(ws.agency.slug),
    );
    expect(response.status).toBe(201);
    const { project } = await response.json();
    expect(project).toMatchObject({ agencyId: ws.agency.id, name: "Site", slug: "site", description: "A site", status: "active" });
    const members = await db.select().from(projectMembers).where(eq(projectMembers.projectId, project.id));
    expect(members).toEqual([expect.objectContaining({ userId: ws.owner.id, role: "manager" })]);
  });

  it("answers 403 for members and clients, 400 for reserved slugs, 409 for taken slugs", async () => {
    const ws = await createWorkspace();
    const post = async (user: typeof ws.owner, body: unknown) =>
      createProject(jsonRequest("/x", { method: "POST", cookie: await cookieFor(user), body }), agencyParams(ws.agency.slug));
    expect((await post(ws.member, { name: "x", slug: "x" })).status).toBe(403);
    expect((await post(ws.client, { name: "x", slug: "x" })).status).toBe(403);
    expect((await post(ws.owner, { name: "x", slug: "settings" })).status).toBe(400);
    expect((await post(ws.owner, { name: "x", slug: ws.project.slug })).status).toBe(409);
    const elsewhere = await createWorkspace();
    expect((await post(ws.owner, { name: "x", slug: elsewhere.project.slug })).status).toBe(201);
  });
});

describe("GET /api/[agencySlug]/projects/[projectSlug]", () => {
  it("returns the project with the caller's effective role", async () => {
    const ws = await createWorkspace();
    const response = await getProject(jsonRequest("/x", { cookie: await cookieFor(ws.member) }), projectParams(ws.agency.slug, ws.project.slug));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.project.id).toBe(ws.project.id);
    expect(body.role).toBe("member");
  });

  it("answers 404 for projects the caller cannot see", async () => {
    const ws = await createWorkspace();
    const other = await seedProject(ws.agency.id);
    expect((await getProject(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), projectParams(ws.agency.slug, other.slug))).status).toBe(404);
  });
});

describe("PATCH /api/[agencySlug]/projects/[projectSlug]", () => {
  it("lets owners and managers rename, describe and archive the project", async () => {
    const ws = await createWorkspace();
    const response = await patchProject(
      jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.owner), body: { name: "Renamed", status: "archived" } }),
      projectParams(ws.agency.slug, ws.project.slug),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).project).toMatchObject({ name: "Renamed", status: "archived" });
  });

  it("answers 403 for contributors and clients", async () => {
    const ws = await createWorkspace();
    const patch = async (user: typeof ws.owner) =>
      patchProject(jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(user), body: { name: "x" } }), projectParams(ws.agency.slug, ws.project.slug));
    expect((await patch(ws.member)).status).toBe(403);
    expect((await patch(ws.client)).status).toBe(403);
  });
});

describe("DELETE /api/[agencySlug]/projects/[projectSlug]", () => {
  it("lets the agency owner delete a project with its tasks and blobs", async () => {
    const ws = await createWorkspace();
    const task = await createTask(ws.project.id);
    await db.insert(attachments).values({ taskId: task.id, uploadedBy: ws.owner.id, url: "https://s.public.blob.vercel-storage.com/tasks/t/a.png", pathname: "p", filename: "a.png", contentType: "image/png", size: 1 });
    const response = await deleteProject(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(ws.owner) }), projectParams(ws.agency.slug, ws.project.slug));
    expect(response.status).toBe(200);
    expect(await db.select().from(projects)).toEqual([]);
    expect(await db.select().from(tasks)).toEqual([]);
    expect(vi.mocked(del)).toHaveBeenCalledWith(["https://s.public.blob.vercel-storage.com/tasks/t/a.png"]);
  });

  it("is refused for managers who are not agency owners", async () => {
    const ws = await createWorkspace();
    const other = await createWorkspace();
    await db.insert(projectMembers).values({ projectId: ws.project.id, userId: other.owner.id, role: "manager" });
    const response = await deleteProject(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(other.owner) }), projectParams(ws.agency.slug, ws.project.slug));
    expect(response.status).toBe(403);
    expect(await db.select().from(projects)).toHaveLength(2);
  });
});
