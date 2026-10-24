import { describe, expect, it } from "vitest";
import {
  requireAgencyAccess,
  requireAgencyMember,
  requireAgencyOwner,
  requireProjectAccess,
  requireTaskAccess,
} from "@/lib/api-auth";
import type { User } from "@/db/schema";
import { createProject, createTask, createWorkspace } from "../helpers/factories";
import { jsonRequest } from "../helpers/request";
import { cookieFor } from "../helpers/session";

const as = async (user: User) => jsonRequest("/api/x", { cookie: await cookieFor(user) });
const anonymous = () => jsonRequest("/api/x");

describe("requireAgencyAccess", () => {
  it("resolves the agency and the caller's role for staff and project clients", async () => {
    const ws = await createWorkspace();
    const owner = await requireAgencyAccess(await as(ws.owner), ws.agency.slug);
    expect(owner.error).toBeUndefined();
    expect(owner.agency?.id).toBe(ws.agency.id);
    expect(owner.agencyRole).toBe("owner");
    expect(owner.session?.userId).toBe(ws.owner.id);
    expect(owner.agency).not.toHaveProperty("anthropicApiKey");

    const client = await requireAgencyAccess(await as(ws.client), ws.agency.slug);
    expect(client.agencyRole).toBeNull();
    expect(client.agency?.id).toBe(ws.agency.id);
  });

  it("answers 401 without a session and 404 for outsiders or unknown slugs", async () => {
    const ws = await createWorkspace();
    expect((await requireAgencyAccess(anonymous(), ws.agency.slug)).error?.status).toBe(401);
    expect((await requireAgencyAccess(await as(ws.outsider), ws.agency.slug)).error?.status).toBe(404);
    expect((await requireAgencyAccess(await as(ws.owner), "nope")).error?.status).toBe(404);
  });
});

describe("requireAgencyMember / requireAgencyOwner", () => {
  it("lets staff through and answers 403 for project-only people", async () => {
    const ws = await createWorkspace();
    expect((await requireAgencyMember(await as(ws.member), ws.agency.slug)).agencyRole).toBe("member");
    const client = await requireAgencyMember(await as(ws.client), ws.agency.slug);
    expect(client.error?.status).toBe(403);
    expect(await client.error?.json()).toEqual({ error: "Forbidden" });
  });

  it("reserves owner-only helpers for owners", async () => {
    const ws = await createWorkspace();
    expect((await requireAgencyOwner(await as(ws.owner), ws.agency.slug)).agencyRole).toBe("owner");
    expect((await requireAgencyOwner(await as(ws.member), ws.agency.slug)).error?.status).toBe(403);
    expect((await requireAgencyOwner(await as(ws.client), ws.agency.slug)).error?.status).toBe(403);
    expect((await requireAgencyOwner(await as(ws.outsider), ws.agency.slug)).error?.status).toBe(404);
    expect((await requireAgencyOwner(anonymous(), ws.agency.slug)).error?.status).toBe(401);
  });
});

describe("requireProjectAccess", () => {
  it("resolves the project with the effective role", async () => {
    const ws = await createWorkspace();
    const result = await requireProjectAccess(await as(ws.client), ws.agency.slug, ws.project.slug);
    expect(result.error).toBeUndefined();
    expect(result.project?.id).toBe(ws.project.id);
    expect(result.role).toBe("client");
    expect(result.agency?.id).toBe(ws.agency.id);

    const staff = await requireProjectAccess(await as(ws.member), ws.agency.slug, ws.project.slug);
    expect(staff.role).toBe("member");
  });

  it("answers 404 for projects the caller cannot see, in either agency", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const elsewhere = await createWorkspace();
    expect((await requireProjectAccess(await as(ws.client), ws.agency.slug, other.slug)).error?.status).toBe(404);
    expect((await requireProjectAccess(await as(ws.owner), elsewhere.agency.slug, elsewhere.project.slug)).error?.status).toBe(404);
    expect((await requireProjectAccess(await as(ws.owner), ws.agency.slug, elsewhere.project.slug)).error?.status).toBe(404);
    expect((await requireProjectAccess(anonymous(), ws.agency.slug, ws.project.slug)).error?.status).toBe(401);
  });
});

describe("requireTaskAccess", () => {
  it("resolves a live task inside the project", async () => {
    const ws = await createWorkspace();
    const task = await createTask(ws.project.id);
    const result = await requireTaskAccess(await as(ws.client), ws.agency.slug, ws.project.slug, task.id);
    expect(result.error).toBeUndefined();
    expect(result.task?.id).toBe(task.id);
    expect(result.role).toBe("client");
  });

  it("answers 400 for a malformed id and 404 for deleted or foreign tasks", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const foreign = await createTask(other.id);
    const gone = await createTask(ws.project.id, { isDeleted: true });
    const req = await as(ws.owner);
    expect((await requireTaskAccess(req, ws.agency.slug, ws.project.slug, "not-a-uuid")).error?.status).toBe(400);
    expect((await requireTaskAccess(req, ws.agency.slug, ws.project.slug, foreign.id)).error?.status).toBe(404);
    expect((await requireTaskAccess(req, ws.agency.slug, ws.project.slug, gone.id)).error?.status).toBe(404);
  });
});
