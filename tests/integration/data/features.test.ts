import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { features, tasks } from "@/db/schema";
import { assertProjectFeature, countTasksByFeature, createFeature, deleteFeature, listFeatures, listFeaturesOfProjects, updateFeature } from "@/lib/data/features";
import { deleteProject } from "@/lib/data/projects";
import { createFeature as seedFeature, createProject, createTask, createWorkspace } from "../../helpers/factories";

const UNKNOWN_ID = "00000000-0000-4000-a000-000000000000";
const namesOf = async (projectId: string) => (await listFeatures(projectId)).map((feature) => feature.name);

describe("listFeatures", () => {
  it("lists the features of one project by position, then by name, finished features included", async () => {
    const ws = await createWorkspace();
    await seedFeature(ws.project.id, { name: "Search", position: 2 });
    await seedFeature(ws.project.id, { name: "Login", position: 1, finishedAt: new Date() });
    await seedFeature(ws.project.id, { name: "Billing", position: 2 });
    await seedFeature((await createProject(ws.agency.id)).id, { name: "Elsewhere" });
    expect(await namesOf(ws.project.id)).toEqual(["Login", "Billing", "Search"]);
  });
});

describe("listFeaturesOfProjects", () => {
  it("lists the features of the named projects only, and nothing for no project", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id);
    await seedFeature(ws.project.id, { name: "Login", position: 1 });
    await seedFeature(second.id, { name: "Search", position: 2 });
    await seedFeature((await createProject(ws.agency.id)).id, { name: "Elsewhere" });
    expect((await listFeaturesOfProjects([ws.project.id, second.id])).map((feature) => feature.name)).toEqual(["Login", "Search"]);
    expect(await listFeaturesOfProjects([])).toEqual([]);
  });
});

describe("countTasksByFeature", () => {
  it("counts the live tasks of each feature of one project", async () => {
    const ws = await createWorkspace();
    const login = await seedFeature(ws.project.id);
    const search = await seedFeature(ws.project.id);
    const other = await createProject(ws.agency.id);
    await createTask(other.id, { featureId: (await seedFeature(other.id)).id });
    await createTask(ws.project.id, { featureId: login.id });
    await createTask(ws.project.id, { featureId: login.id, status: "done" });
    await createTask(ws.project.id, { featureId: login.id, isDeleted: true });
    await createTask(ws.project.id, { featureId: search.id, isDeleted: true });
    await createTask(ws.project.id);
    expect(await countTasksByFeature(ws.project.id)).toEqual(new Map([[login.id, 2]]));
  });
});

describe("createFeature", () => {
  it("puts a new feature last, and open", async () => {
    const { project } = await createWorkspace();
    await createFeature(project.id, { name: "Search" });
    expect(await createFeature(project.id, { name: "Login" })).toMatchObject({ projectId: project.id, name: "Login", finishedAt: null });
    expect(await namesOf(project.id)).toEqual(["Search", "Login"]);
  });

  it("refuses a name that the project has already, whatever its case, but not a name of another project", async () => {
    const ws = await createWorkspace();
    await createFeature(ws.project.id, { name: "Login" });
    await expect(createFeature(ws.project.id, { name: "LOGIN" })).rejects.toMatchObject({ code: "conflict" });
    await expect(createFeature((await createProject(ws.agency.id)).id, { name: "Login" })).resolves.toMatchObject({ name: "Login" });
  });
});

describe("updateFeature", () => {
  it("renames a feature, and refuses a taken name", async () => {
    const { project } = await createWorkspace();
    await createFeature(project.id, { name: "Login" });
    const search = await createFeature(project.id, { name: "Search" });
    await expect(updateFeature(project.id, search.id, { name: "login" })).rejects.toMatchObject({ code: "conflict" });
    expect(await updateFeature(project.id, search.id, { name: "SEARCH" })).toMatchObject({ id: search.id, name: "SEARCH", finishedAt: null });
  });

  it("finishes a feature and reopens it, and keeps its name and tasks", async () => {
    const { project } = await createWorkspace();
    const login = await createFeature(project.id, { name: "Login" });
    const task = await createTask(project.id, { featureId: login.id });
    expect(await updateFeature(project.id, login.id, { finished: true })).toMatchObject({ name: "Login", finishedAt: expect.any(Date) });
    expect((await db.select().from(tasks).where(eq(tasks.id, task.id)))[0].featureId).toBe(login.id);
    expect(await updateFeature(project.id, login.id, { finished: false })).toMatchObject({ name: "Login", finishedAt: null });
  });

  it("keeps the day on which a feature was finished when it is renamed or finished again", async () => {
    const { project } = await createWorkspace();
    const finishedAt = new Date("2026-10-01T12:00:00.000Z");
    const login = await seedFeature(project.id, { finishedAt });
    expect(await updateFeature(project.id, login.id, { name: "Sign-in" })).toMatchObject({ name: "Sign-in", finishedAt });
    expect(await updateFeature(project.id, login.id, { finished: true })).toMatchObject({ finishedAt });
  });

  it("does not find a feature of another project", async () => {
    const ws = await createWorkspace();
    const foreign = await seedFeature((await createProject(ws.agency.id)).id, { name: "Foreign" });
    await expect(updateFeature(ws.project.id, foreign.id, { name: "Mine" })).rejects.toMatchObject({ code: "not_found" });
    expect((await db.select().from(features).where(eq(features.id, foreign.id)))[0].name).toBe("Foreign");
  });
});

describe("deleteFeature", () => {
  it("keeps the tasks of the feature, without a feature", async () => {
    const { project } = await createWorkspace();
    const login = await seedFeature(project.id);
    const task = await createTask(project.id, { featureId: login.id });
    await deleteFeature(project.id, login.id);
    expect(await listFeatures(project.id)).toEqual([]);
    expect((await db.select().from(tasks).where(eq(tasks.id, task.id)))[0]).toMatchObject({ featureId: null, isDeleted: false });
  });

  it("does not find an unknown feature or a feature of another project", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const foreign = await seedFeature(other.id);
    await expect(deleteFeature(ws.project.id, foreign.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(deleteFeature(ws.project.id, UNKNOWN_ID)).rejects.toMatchObject({ code: "not_found" });
    expect(await listFeatures(other.id)).toHaveLength(1);
  });
});

describe("assertProjectFeature", () => {
  it("accepts an open feature of the project and no feature, and refuses a foreign and a finished feature", async () => {
    const ws = await createWorkspace();
    const open = await seedFeature(ws.project.id);
    const finished = await seedFeature(ws.project.id, { finishedAt: new Date() });
    const foreign = await seedFeature((await createProject(ws.agency.id)).id);
    for (const featureId of [open.id, null, undefined]) {
      await expect(assertProjectFeature(ws.project.id, featureId, db)).resolves.toBeUndefined();
    }
    await expect(assertProjectFeature(ws.project.id, foreign.id, db)).rejects.toMatchObject({ code: "invalid", message: "That feature is not part of this project" });
    await expect(assertProjectFeature(ws.project.id, finished.id, db)).rejects.toMatchObject({ code: "invalid", message: "That feature is finished; reopen it first" });
  });
});

describe("deleteProject", () => {
  it("deletes the features of the project with it", async () => {
    const { project } = await createWorkspace();
    await createTask(project.id, { featureId: (await seedFeature(project.id)).id });
    await deleteProject(project.id);
    expect(await db.select().from(features)).toEqual([]);
  });
});
