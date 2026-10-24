import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { del } from "@vercel/blob";
import { db } from "@/db";
import { attachments, projectMembers, projects, tasks } from "@/db/schema";
import {
  createProject as createProjectData,
  deleteProject,
  getProjectBySlug,
  listProjectsForUser,
  updateProject,
} from "@/lib/data/projects";
import {
  addProjectMember,
  createProject,
  createTask,
  createWorkspace,
} from "../../helpers/factories";

describe("listProjectsForUser", () => {
  it("shows agency staff every project with their agency role", async () => {
    const { agency, project, member } = await createWorkspace();
    const other = await createProject(agency.id, { name: "Other" });
    const list = await listProjectsForUser(agency.id, member.id);
    expect(list.map((p) => [p.id, p.role]).sort()).toEqual(
      [
        [project.id, "member"],
        [other.id, "member"],
      ].sort(),
    );
  });

  it("shows clients only the projects they belong to, with their project role", async () => {
    const { agency, project, client } = await createWorkspace();
    await createProject(agency.id);
    const list = await listProjectsForUser(agency.id, client.id);
    expect(list).toEqual([expect.objectContaining({ id: project.id, role: "client" })]);
  });

  it("never leaks projects from another agency", async () => {
    const ws = await createWorkspace();
    const elsewhere = await createWorkspace();
    await addProjectMember(elsewhere.project.id, ws.owner.id, "manager");
    expect((await listProjectsForUser(ws.agency.id, ws.owner.id)).map((p) => p.id)).toEqual([ws.project.id]);
  });
});

describe("createProject", () => {
  it("creates the project and makes the creator its manager atomically", async () => {
    const { agency, owner } = await createWorkspace();
    const project = await createProjectData(agency.id, { name: "Site", slug: "site", description: null }, owner.id);
    expect(project).toMatchObject({ agencyId: agency.id, slug: "site", status: "active" });
    const members = await db.select().from(projectMembers).where(eq(projectMembers.projectId, project.id));
    expect(members).toEqual([expect.objectContaining({ userId: owner.id, role: "manager" })]);
  });

  it("keeps slugs unique per agency only", async () => {
    const ws = await createWorkspace();
    const elsewhere = await createWorkspace();
    await createProjectData(ws.agency.id, { name: "Site", slug: "site" }, ws.owner.id);
    await expect(
      createProjectData(ws.agency.id, { name: "Site 2", slug: "site" }, ws.owner.id),
    ).rejects.toMatchObject({ code: "conflict" });
    await expect(
      createProjectData(elsewhere.agency.id, { name: "Site", slug: "site" }, elsewhere.owner.id),
    ).resolves.toMatchObject({ slug: "site" });
  });
});

describe("getProjectBySlug / updateProject", () => {
  it("resolves within the agency and updates the editable fields", async () => {
    const { agency, project } = await createWorkspace();
    expect((await getProjectBySlug(agency.id, project.slug))?.id).toBe(project.id);
    const elsewhere = await createWorkspace();
    expect(await getProjectBySlug(elsewhere.agency.id, project.slug)).toBeNull();

    const updated = await updateProject(project.id, { name: "Renamed", status: "archived" });
    expect(updated).toMatchObject({ name: "Renamed", status: "archived" });
    expect(await updateProject("00000000-0000-4000-a000-000000000009", { name: "x" })).toBeNull();
  });
});

describe("deleteProject", () => {
  it("removes the project with its tasks and deletes their blobs", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id);
    await db.insert(attachments).values({
      taskId: task.id,
      uploadedBy: owner.id,
      url: "https://abc.public.blob.vercel-storage.com/tasks/x/a.png",
      pathname: "tasks/x/a.png",
      filename: "a.png",
      contentType: "image/png",
      size: 10,
    });

    expect(await deleteProject(project.id)).toBe(true);
    expect(await db.select().from(projects)).toEqual([]);
    expect(await db.select().from(tasks)).toEqual([]);
    expect(vi.mocked(del)).toHaveBeenCalledWith(["https://abc.public.blob.vercel-storage.com/tasks/x/a.png"]);
  });

  it("is false for an unknown project and does not touch storage", async () => {
    expect(await deleteProject("00000000-0000-4000-a000-000000000009")).toBe(false);
    expect(vi.mocked(del)).not.toHaveBeenCalled();
  });
});

describe("updateProject with nothing to change", () => {
  it("returns the project unchanged instead of failing", async () => {
    const { project } = await createWorkspace();
    expect(await updateProject(project.id, {})).toMatchObject({ id: project.id, name: project.name });
  });
});
