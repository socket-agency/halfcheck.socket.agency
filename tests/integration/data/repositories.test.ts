import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { repositories, tasks } from "@/db/schema";
import { deleteProject } from "@/lib/data/projects";
import { countTasksByRepository, createRepository, deleteRepository, listRepositories, updateRepository } from "@/lib/data/repositories";
import { createProject, createRepository as seedRepository, createTask, createWorkspace } from "../../helpers/factories";

const UNKNOWN_ID = "00000000-0000-4000-a000-000000000000";
const namesOf = async (projectId: string) => (await listRepositories(projectId)).map((repository) => repository.name);

describe("listRepositories", () => {
  it("lists the repositories of one project by position, then by name", async () => {
    const ws = await createWorkspace();
    await seedRepository(ws.project.id, { name: "Web", position: 2 });
    await seedRepository(ws.project.id, { name: "iOS", position: 1 });
    await seedRepository(ws.project.id, { name: "API", position: 2 });
    await seedRepository((await createProject(ws.agency.id)).id, { name: "Elsewhere" });
    expect(await namesOf(ws.project.id)).toEqual(["iOS", "API", "Web"]);
  });
});

describe("countTasksByRepository", () => {
  it("counts the live tasks of each repository of one project", async () => {
    const ws = await createWorkspace();
    const api = await seedRepository(ws.project.id, { name: "API" });
    const web = await seedRepository(ws.project.id, { name: "Web" });
    const other = await createProject(ws.agency.id);
    await createTask(other.id, { repositoryId: (await seedRepository(other.id)).id });
    await createTask(ws.project.id, { repositoryId: api.id });
    await createTask(ws.project.id, { repositoryId: api.id, status: "done" });
    await createTask(ws.project.id, { repositoryId: api.id, isDeleted: true });
    await createTask(ws.project.id, { repositoryId: web.id, isDeleted: true });
    await createTask(ws.project.id);
    expect(await countTasksByRepository(ws.project.id)).toEqual(new Map([[api.id, 2]]));
  });
});

describe("createRepository", () => {
  it("puts a new repository last and stores its remote normalized", async () => {
    const { project } = await createWorkspace();
    await createRepository(project.id, { name: "Web" });
    const api = await createRepository(project.id, { name: "API", remote: "git@github.com:Org/api.git" });
    expect(api).toMatchObject({ projectId: project.id, name: "API", remote: "github.com/Org/api" });
    expect(await namesOf(project.id)).toEqual(["Web", "API"]);
  });

  it("refuses a name that the project has already, whatever its case, but not a name of another project", async () => {
    const ws = await createWorkspace();
    await createRepository(ws.project.id, { name: "API" });
    await expect(createRepository(ws.project.id, { name: "api" })).rejects.toMatchObject({ code: "conflict" });
    await expect(createRepository((await createProject(ws.agency.id)).id, { name: "API" })).resolves.toMatchObject({ name: "API" });
  });

  it("refuses another spelling of a remote that the project has already, and allows many without a remote", async () => {
    const { project } = await createWorkspace();
    await createRepository(project.id, { name: "API", remote: "git@github.com:Org/api.git" });
    await expect(createRepository(project.id, { name: "Backend", remote: "https://github.com/Org/api" })).rejects.toMatchObject({ code: "conflict" });
    await createRepository(project.id, { name: "Web" });
    await createRepository(project.id, { name: "iOS", remote: null });
    expect(await namesOf(project.id)).toEqual(["API", "Web", "iOS"]);
  });

  it("refuses a remote that is a local path", async () => {
    const { project } = await createWorkspace();
    await expect(createRepository(project.id, { name: "API", remote: "/Users/me/code/api" })).rejects.toMatchObject({ code: "invalid" });
    expect(await namesOf(project.id)).toEqual([]);
  });
});

describe("updateRepository", () => {
  it("changes only the given fields and can clear the remote", async () => {
    const { project } = await createWorkspace();
    const api = await createRepository(project.id, { name: "API", remote: "github.com/Org/api" });
    expect(await updateRepository(project.id, api.id, { name: "Backend" })).toMatchObject({ name: "Backend", remote: "github.com/Org/api" });
    expect(await updateRepository(project.id, api.id, { remote: "https://github.com/Org/backend.git" })).toMatchObject({ name: "Backend", remote: "github.com/Org/backend" });
    expect(await updateRepository(project.id, api.id, { remote: null })).toMatchObject({ name: "Backend", remote: null });
  });

  it("refuses a taken name, a taken remote and a remote that is not a remote", async () => {
    const { project } = await createWorkspace();
    await createRepository(project.id, { name: "API", remote: "github.com/Org/api" });
    const web = await createRepository(project.id, { name: "Web" });
    await expect(updateRepository(project.id, web.id, { name: "api" })).rejects.toMatchObject({ code: "conflict" });
    await expect(updateRepository(project.id, web.id, { remote: "github.com/Org/api" })).rejects.toMatchObject({ code: "conflict" });
    await expect(updateRepository(project.id, web.id, { remote: "not a remote" })).rejects.toMatchObject({ code: "invalid" });
    expect(await updateRepository(project.id, web.id, { name: "WEB" })).toMatchObject({ name: "WEB", remote: null });
  });

  it("does not find a repository of another project", async () => {
    const ws = await createWorkspace();
    const foreign = await seedRepository((await createProject(ws.agency.id)).id, { name: "Foreign" });
    await expect(updateRepository(ws.project.id, foreign.id, { name: "Mine" })).rejects.toMatchObject({ code: "not_found" });
    expect((await db.select().from(repositories).where(eq(repositories.id, foreign.id)))[0].name).toBe("Foreign");
  });
});

describe("deleteRepository", () => {
  it("keeps the tasks of the repository, without a repository", async () => {
    const { project } = await createWorkspace();
    const api = await seedRepository(project.id);
    const task = await createTask(project.id, { repositoryId: api.id });
    await deleteRepository(project.id, api.id);
    expect(await listRepositories(project.id)).toEqual([]);
    expect((await db.select().from(tasks).where(eq(tasks.id, task.id)))[0]).toMatchObject({ repositoryId: null, isDeleted: false });
  });

  it("does not find an unknown repository or a repository of another project", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const foreign = await seedRepository(other.id);
    await expect(deleteRepository(ws.project.id, foreign.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(deleteRepository(ws.project.id, UNKNOWN_ID)).rejects.toMatchObject({ code: "not_found" });
    expect(await listRepositories(other.id)).toHaveLength(1);
  });
});

describe("deleteProject", () => {
  it("deletes the repositories of the project with it", async () => {
    const { project } = await createWorkspace();
    await createTask(project.id, { repositoryId: (await seedRepository(project.id)).id });
    await deleteProject(project.id);
    expect(await db.select().from(repositories)).toEqual([]);
  });
});
