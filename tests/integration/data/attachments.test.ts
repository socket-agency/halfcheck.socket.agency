import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { del } from "@vercel/blob";
import { db } from "@/db";
import { taskEvents } from "@/db/schema";
import {
  getAttachment,
  listAttachments,
  registerAttachment,
  removeAttachment,
} from "@/lib/data/attachments";
import { createProject, createTask, createWorkspace } from "../../helpers/factories";

const blob = (name: string) => ({
  url: `https://s.public.blob.vercel-storage.com/tasks/t/${name}`,
  pathname: `tasks/t/${name}`,
  filename: name,
  contentType: "image/png",
  size: 12,
});

describe("attachments", () => {
  it("registers, lists and reads attachments within their task", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const task = await createTask(ws.project.id);
    const otherTask = await createTask(other.id);

    const a = await registerAttachment(task.id, ws.owner.id, blob("a.png"));
    await registerAttachment(otherTask.id, ws.owner.id, blob("b.png"));
    expect(a).toMatchObject({ taskId: task.id, uploadedBy: ws.owner.id, filename: "a.png" });

    expect((await listAttachments(task.id)).map((x) => x.filename)).toEqual(["a.png"]);
    expect((await getAttachment(task.id, a.id))?.id).toBe(a.id);
    expect(await getAttachment(otherTask.id, a.id)).toBeNull();

    const events = await db.select().from(taskEvents).where(eq(taskEvents.taskId, task.id));
    expect(events).toEqual([
      expect.objectContaining({ type: "attachment_added", actorId: ws.owner.id, metadata: { attachmentId: a.id, filename: "a.png" } }),
    ]);
  });

  it("refuses to register the same blob twice", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id);
    const second = await createTask(project.id);
    await registerAttachment(task.id, owner.id, blob("a.png"));
    await expect(registerAttachment(second.id, owner.id, blob("a.png"))).rejects.toMatchObject({ code: "conflict" });
  });

  it("removes the row, the blob and logs attachment_removed", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id);
    const a = await registerAttachment(task.id, owner.id, blob("a.png"));

    const removed = await removeAttachment(task.id, a.id, owner.id);
    expect(removed?.id).toBe(a.id);
    expect(await listAttachments(task.id)).toEqual([]);
    expect(vi.mocked(del)).toHaveBeenCalledWith(a.url);
    const types = (await db.select().from(taskEvents).where(eq(taskEvents.taskId, task.id))).map((e) => e.type);
    expect(types).toEqual(["attachment_added", "attachment_removed"]);

    expect(await removeAttachment(task.id, a.id, owner.id)).toBeNull();
  });

  it("does not remove an attachment through another task", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id);
    const second = await createTask(project.id);
    const a = await registerAttachment(task.id, owner.id, blob("a.png"));
    expect(await removeAttachment(second.id, a.id, owner.id)).toBeNull();
    expect(vi.mocked(del)).not.toHaveBeenCalled();
  });
});
