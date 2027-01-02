import { describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { comments, taskEvents } from "@/db/schema";
import { addComment, listComments } from "@/lib/data/comments";
import { listTaskEvents } from "@/lib/data/events";
import { unreadMessages } from "@/lib/data/sessions";
import { logTaskEvent } from "@/lib/task-events";
import { createSession, createTask, createUser, createWorkspace, addProjectMember } from "../../helpers/factories";

describe("comments", () => {
  it("adds a comment with its author's name and team and logs comment_added", async () => {
    const { project, owner, client } = await createWorkspace();
    const task = await createTask(project.id);

    const mine = await addComment(task.id, owner.id, "Looks good", "person");
    expect(mine).toMatchObject({ body: "Looks good", authorId: owner.id, authorName: "Owner", authorTeam: "agency" });

    const theirs = await addComment(task.id, client.id, "Thanks", "person");
    expect(theirs.authorTeam).toBe("client");

    const list = await listComments(task.id);
    expect(list.map((c) => c.body)).toEqual(["Looks good", "Thanks"]);
    expect(list[0]).not.toHaveProperty("password");

    const events = await db.select().from(taskEvents).where(eq(taskEvents.taskId, task.id)).orderBy(asc(taskEvents.createdAt), asc(taskEvents.id));
    expect(events).toEqual([
      expect.objectContaining({ type: "comment_added", actorId: owner.id, metadata: { commentId: mine.id } }),
      expect.objectContaining({ type: "comment_added", actorId: client.id }),
    ]);
  });

  it("writes a comment on a task with a session, and the session gets it", async () => {
    const { project, owner } = await createWorkspace();
    const session = await createSession(project.id, owner.id);
    const task = await createTask(project.id, { sessionId: session.id });
    const written = [await addComment(task.id, owner.id, "First", "person"), await addComment(task.id, owner.id, "Second", "person")];
    expect((await listComments(task.id)).map(({ id }) => id)).toEqual(written.map(({ id }) => id));
    expect((await unreadMessages(project.id, session.id)).map(({ seq, body }) => [seq, body])).toEqual(written.map(({ seq, body }) => [seq, body]));
  });

  it("labels outside contributors as agency team and people with no membership as unknown", async () => {
    const { project } = await createWorkspace();
    const task = await createTask(project.id);
    const freelancer = await createUser({ name: "Free" });
    await addProjectMember(project.id, freelancer.id, "contributor");
    const stranger = await createUser({ name: "Stranger" });

    expect((await addComment(task.id, freelancer.id, "hi", "person")).authorTeam).toBe("agency");
    expect((await addComment(task.id, stranger.id, "hi", "person")).authorTeam).toBeNull();
  });
});

describe("who wrote a comment", () => {
  it("records whether a person or an agent wrote it, and does not know it for an older comment", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id);
    await db.insert(comments).values({ taskId: task.id, authorId: owner.id, body: "Old" });
    expect((await addComment(task.id, owner.id, "By hand", "person")).createdVia).toBe("person");
    expect((await addComment(task.id, owner.id, "Done", "agent")).createdVia).toBe("agent");
    expect((await listComments(task.id)).map((comment) => comment.createdVia)).toEqual([null, "person", "agent"]);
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

describe("insertion order", () => {
  // Rows written in one transaction share `created_at`, and ids are random, so
  // ordering must come from the insertion sequence rather than the timestamp.
  const LATE_ID = "ffffffff-ffff-4fff-afff-ffffffffffff";
  const EARLY_ID = "00000000-0000-4000-a000-000000000000";
  const at = new Date("2026-01-01T00:00:00.000Z");

  it("keeps events that share a timestamp in the order they were logged", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id);
    await db.insert(taskEvents).values({ id: LATE_ID, taskId: task.id, actorId: owner.id, type: "title_changed", createdAt: at });
    await db.insert(taskEvents).values({ id: EARLY_ID, taskId: task.id, actorId: owner.id, type: "status_changed", createdAt: at });
    expect((await listTaskEvents(task.id)).map((e) => e.id)).toEqual([LATE_ID, EARLY_ID]);
  });

  it("keeps comments that share a timestamp in the order they were posted", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id);
    await db.insert(comments).values({ id: LATE_ID, taskId: task.id, authorId: owner.id, body: "first", createdAt: at });
    await db.insert(comments).values({ id: EARLY_ID, taskId: task.id, authorId: owner.id, body: "second", createdAt: at });
    expect((await listComments(task.id)).map((c) => c.body)).toEqual(["first", "second"]);
  });
});
