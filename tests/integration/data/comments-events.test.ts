import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { taskEvents } from "@/db/schema";
import { addComment, listComments } from "@/lib/data/comments";
import { listTaskEvents } from "@/lib/data/events";
import { logTaskEvent } from "@/lib/task-events";
import { createTask, createUser, createWorkspace, addProjectMember } from "../../helpers/factories";

describe("comments", () => {
  it("adds a comment with its author's name and team and logs comment_added", async () => {
    const { project, owner, client } = await createWorkspace();
    const task = await createTask(project.id);

    const mine = await addComment(task.id, owner.id, "Looks good");
    expect(mine).toMatchObject({ body: "Looks good", authorId: owner.id, authorName: "Owner", authorTeam: "agency" });

    const theirs = await addComment(task.id, client.id, "Thanks");
    expect(theirs.authorTeam).toBe("client");

    const list = await listComments(task.id);
    expect(list.map((c) => c.body)).toEqual(["Looks good", "Thanks"]);
    expect(list[0]).not.toHaveProperty("password");

    const events = await db.select().from(taskEvents).where(eq(taskEvents.taskId, task.id));
    expect(events).toEqual([
      expect.objectContaining({ type: "comment_added", actorId: owner.id, metadata: { commentId: mine.id } }),
      expect.objectContaining({ type: "comment_added", actorId: client.id }),
    ]);
  });

  it("labels outside contributors as agency team and people with no membership as unknown", async () => {
    const { project } = await createWorkspace();
    const task = await createTask(project.id);
    const freelancer = await createUser({ name: "Free" });
    await addProjectMember(project.id, freelancer.id, "contributor");
    const stranger = await createUser({ name: "Stranger" });

    expect((await addComment(task.id, freelancer.id, "hi")).authorTeam).toBe("agency");
    expect((await addComment(task.id, stranger.id, "hi")).authorTeam).toBeNull();
  });
});

describe("listTaskEvents", () => {
  it("returns events in order with actor names, and null actor for system events", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id);
    await logTaskEvent({ taskId: task.id, actorId: owner.id, type: "status_changed", oldValue: "todo", newValue: "done" });
    await logTaskEvent({ taskId: task.id, actorId: null, type: "reviewer_changed", oldValue: "client", newValue: null, metadata: { migration: "0012_multi_tenant" } });

    const events = await listTaskEvents(task.id);
    expect(events).toEqual([
      expect.objectContaining({ type: "status_changed", actorId: owner.id, actorName: "Owner", actorTeam: "agency", oldValue: "todo", newValue: "done" }),
      expect.objectContaining({ type: "reviewer_changed", actorId: null, actorName: null, actorTeam: null, metadata: { migration: "0012_multi_tenant" } }),
    ]);
    expect(typeof events[0].createdAt).toBe("string");
  });

  it("still lists events of a soft-deleted task", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { isDeleted: true });
    await logTaskEvent({ taskId: task.id, actorId: owner.id, type: "task_deleted" });
    expect(await listTaskEvents(task.id)).toHaveLength(1);
  });
});
