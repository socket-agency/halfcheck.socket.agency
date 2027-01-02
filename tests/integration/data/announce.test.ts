import { describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { comments } from "@/db/schema";
import { getTools } from "@/lib/ai/tools";
import { changeFeed } from "@/lib/change-feed";
import { updateAgency } from "@/lib/data/agencies";
import { registerAttachment, removeAttachment } from "@/lib/data/attachments";
import { addComment } from "@/lib/data/comments";
import {
  addAgencyMember,
  addProjectMember,
  removeAgencyMember,
  removeProjectMember,
  updateAgencyMemberRole,
  updateProjectMemberRole,
} from "@/lib/data/members";
import { createProject, deleteProject, updateProject } from "@/lib/data/projects";
import { createFeature, deleteFeature, updateFeature } from "@/lib/data/features";
import { createRepository, deleteRepository, updateRepository } from "@/lib/data/repositories";
import { endSession, markRead, startSession, touchSession, unreadMessages } from "@/lib/data/sessions";
import { createTasks, deleteTask, moveTask, updateTask } from "@/lib/data/tasks";
import { createTaskSchema } from "@/lib/schemas/task";
import * as rows from "../../helpers/factories";

type Workspace = Awaited<ReturnType<typeof rows.createWorkspace>>;

const published = () => vi.mocked(changeFeed.publish).mock.calls;
const blob = { url: "https://x.private.blob.vercel-storage.com/a.png", pathname: "a.png", filename: "a.png", contentType: "image/png", size: 1 };
const newTask = (title: string) => ({ ...createTaskSchema.parse({ title }), place: "top" as const });

const taskWrites: Record<string, (ws: Workspace) => Promise<() => Promise<unknown>>> = {
  "creating tasks": async (ws) => () => createTasks(ws.project.id, [newTask("A"), newTask("B")], ws.owner.id, "agent"),
  "updating a task": async (ws) => {
    const task = await rows.createTask(ws.project.id);
    return () => updateTask(ws.project.id, task.id, { title: "New" }, ws.owner.id);
  },
  "moving a task": async (ws) => {
    const task = await rows.createTask(ws.project.id);
    return () => moveTask(ws.project.id, task.id, { status: "done", afterId: null }, ws.owner.id);
  },
  "deleting a task": async (ws) => {
    const task = await rows.createTask(ws.project.id);
    return () => deleteTask(ws.project.id, task.id, ws.owner.id);
  },
  "adding a comment": async (ws) => {
    const task = await rows.createTask(ws.project.id);
    return () => addComment(task.id, ws.owner.id, "Hello", "person");
  },
  "a session that read its comments": async (ws) => {
    const session = await rows.createSession(ws.project.id, ws.owner.id);
    const task = await rows.createTask(ws.project.id, { sessionId: session.id });
    const [{ seq }] = await db.insert(comments).values({ taskId: task.id, authorId: ws.owner.id, body: "Hello", createdVia: "person" }).returning();
    return () => markRead(ws.project.id, session.id, seq!);
  },
  "attaching a file": async (ws) => {
    const task = await rows.createTask(ws.project.id);
    return () => registerAttachment(task.id, ws.owner.id, blob);
  },
  "removing a file": async (ws) => {
    const task = await rows.createTask(ws.project.id);
    const attachment = await registerAttachment(task.id, ws.owner.id, blob);
    await vi.waitFor(() => expect(published()).toHaveLength(1));
    vi.mocked(changeFeed.publish).mockClear();
    return () => removeAttachment(task.id, attachment.id, ws.owner.id);
  },
};

const structureWrites: typeof taskWrites = {
  "adding a repository": async (ws) => () => createRepository(ws.project.id, { name: "Web" }),
  "renaming a repository": async (ws) => {
    const repository = await rows.createRepository(ws.project.id);
    return () => updateRepository(ws.project.id, repository.id, { name: "App" });
  },
  "deleting a repository": async (ws) => {
    const repository = await rows.createRepository(ws.project.id);
    return () => deleteRepository(ws.project.id, repository.id);
  },
  "adding a feature": async (ws) => () => createFeature(ws.project.id, { name: "Search" }),
  "renaming a feature": async (ws) => {
    const feature = await rows.createFeature(ws.project.id);
    return () => updateFeature(ws.project.id, feature.id, { name: "Full-text search" });
  },
  "finishing a feature": async (ws) => {
    const feature = await rows.createFeature(ws.project.id);
    return () => updateFeature(ws.project.id, feature.id, { finished: true });
  },
  "deleting a feature": async (ws) => {
    const feature = await rows.createFeature(ws.project.id);
    return () => deleteFeature(ws.project.id, feature.id);
  },
  "starting a session": async (ws) => () => startSession(ws.project.id, ws.owner.id, { name: "Search" }),
  "ending a session": async (ws) => {
    const session = await rows.createSession(ws.project.id, ws.owner.id);
    return () => endSession(ws.project.id, session.id);
  },
  "renaming a project": async (ws) => () => updateProject(ws.project.id, { name: "Renamed" }),
  "deleting a project": async (ws) => () => deleteProject(ws.project.id),
};

describe("a write that a board, a task, the dashboard or the sidebar shows", () => {
  it.each([
    ...Object.entries(taskWrites).map(([name, prepare]) => [name, "task", prepare] as const),
    ...Object.entries(structureWrites).map(([name, prepare]) => [name, "structure", prepare] as const),
  ])("%s announces its project to the agency once, by id only, as a change of kind %s", async (_, kind, prepare) => {
    const ws = await rows.createWorkspace();
    const write = await prepare(ws);
    await write();
    await vi.waitFor(() => expect(published()).toEqual([[ws.agency.id, { kind, projectId: ws.project.id, userId: null }]]));
  });

  it("creating a project announces the project and its creator, whose access it changes", async () => {
    const ws = await rows.createWorkspace();
    const project = await createProject(ws.agency.id, { name: "Fresh", slug: "fresh" }, ws.owner.id);
    await vi.waitFor(() => expect(published()).toEqual([[ws.agency.id, { kind: "structure", projectId: project.id, userId: ws.owner.id }]]));
  });

  it("renaming the agency announces a change without a project", async () => {
    const ws = await rows.createWorkspace();
    await updateAgency(ws.agency.id, { name: "Renamed" });
    await vi.waitFor(() => expect(published()).toEqual([[ws.agency.id, { kind: "structure", projectId: null, userId: null }]]));
  });

  it("the assistant's change is announced like any other", async () => {
    const ws = await rows.createWorkspace();
    const tools = getTools({
      userId: ws.owner.id,
      agency: ws.agency,
      agencyRole: "owner",
      role: "owner",
      project: null,
      projects: [{ ...ws.project, role: "owner", formerSlugs: [] }],
    });
    const task = await rows.createTask(ws.project.id);
    await tools.updateTask?.execute?.({ taskId: task.id, title: "New" }, { toolCallId: "t", messages: [] });
    await vi.waitFor(() => expect(published()).toEqual([[ws.agency.id, { kind: "task", projectId: ws.project.id, userId: null }]]));
  });
});

describe("a sign of life of a session", () => {
  it("is not announced, because it arrives every few seconds", async () => {
    const ws = await rows.createWorkspace();
    const session = await rows.createSession(ws.project.id, ws.owner.id);
    await touchSession(ws.project.id, session.id);
    await unreadMessages(ws.project.id, session.id);
    await markRead(ws.project.id, session.id, 0);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(published()).toEqual([]);
  });
});

const accessWrites: Record<string, (ws: Workspace) => Promise<{ userId: string; write: () => Promise<unknown> }>> = {
  "joining the agency": async (ws) => ({
    userId: ws.outsider.id,
    write: () => addAgencyMember(ws.agency.id, { email: ws.outsider.email, role: "member" }),
  }),
  "a new agency role": async (ws) => ({ userId: ws.member.id, write: () => updateAgencyMemberRole(ws.agency.id, ws.member.id, "owner") }),
  "leaving the agency": async (ws) => ({ userId: ws.member.id, write: () => removeAgencyMember(ws.agency.id, ws.member.id) }),
  "joining a project": async (ws) => ({
    userId: ws.outsider.id,
    write: () => addProjectMember(ws.project.id, { email: ws.outsider.email, role: "client" }),
  }),
  "a new project role": async (ws) => ({ userId: ws.client.id, write: () => updateProjectMemberRole(ws.project.id, ws.client.id, "manager") }),
  "leaving a project": async (ws) => ({ userId: ws.client.id, write: () => removeProjectMember(ws.project.id, ws.client.id) }),
};

describe("a change of what a person may see", () => {
  it.each(Object.entries(accessWrites))("%s announces the person and no project", async (_, prepare) => {
    const ws = await rows.createWorkspace();
    const { userId, write } = await prepare(ws);
    await write();
    await vi.waitFor(() => expect(published()).toEqual([[ws.agency.id, { kind: "structure", projectId: null, userId }]]));
  });
});

describe("a feed that fails", () => {
  const update = async () => {
    const ws = await rows.createWorkspace();
    const task = await rows.createTask(ws.project.id);
    return updateTask(ws.project.id, task.id, { title: "Saved" }, ws.owner.id);
  };

  it("does not fail the write", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(changeFeed.publish).mockRejectedValueOnce(new Error("down"));
    expect(await update()).toMatchObject({ title: "Saved" });
    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1));
    log.mockRestore();
  });

  it("does not delay the write", async () => {
    vi.mocked(changeFeed.publish).mockReturnValueOnce(new Promise(() => undefined));
    expect(await update()).toMatchObject({ title: "Saved" });
  });

  it("is not asked when nothing was written", async () => {
    const ws = await rows.createWorkspace();
    const task = await rows.createTask(ws.project.id);
    expect(await updateTask(ws.agency.id, task.id, { title: "New" }, ws.owner.id)).toBeNull();
    await expect(moveTask(ws.project.id, task.id, { status: "done", afterId: task.id }, ws.owner.id)).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(published()).toEqual([]);
  });
});
