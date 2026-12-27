import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { del, get, head } from "@vercel/blob";
import { db } from "@/db";
import { attachments, taskEvents } from "@/db/schema";
import { GET as listAttachments, POST as postAttachment } from "@/app/api/[agencySlug]/[projectSlug]/tasks/[id]/attachments/route";
import { DELETE as deleteAttachment } from "@/app/api/[agencySlug]/[projectSlug]/tasks/[id]/attachments/[attachmentId]/route";
import { GET as downloadAttachment } from "@/app/api/[agencySlug]/[projectSlug]/tasks/[id]/attachments/[attachmentId]/file/route";
import { registerAttachment } from "@/lib/data/attachments";
import { createTask as seedTask, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

vi.mock("@vercel/blob/client", () => ({
  // Stand-in that runs the route's policy callback the way the real helper does and echoes the result.
  handleUpload: vi.fn(async ({ body, onBeforeGenerateToken }) => {
    const options = await onBeforeGenerateToken(body.payload.pathname, body.payload.clientPayload, body.payload.multipart);
    return { type: "blob.generate-client-token", clientToken: JSON.stringify(options) };
  }),
}));

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
const taskParams = (ws: Workspace, id: string) => ({
  params: Promise.resolve({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug, id }),
});
const attachmentParams = (ws: Workspace, id: string, attachmentId: string) => ({
  params: Promise.resolve({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug, id, attachmentId }),
});
const STORE = "https://abc123.private.blob.vercel-storage.com";
const blobOf = (taskId: string, name = "photo-x1.png") => ({
  url: `${STORE}/tasks/${taskId}/${name}`,
  pathname: `tasks/${taskId}/${name}`,
  filename: name,
  contentType: "image/png",
  size: 1234,
});
const handshake = (pathname: string) => ({
  type: "blob.generate-client-token",
  payload: { pathname, callbackUrl: "http://localhost/x", clientPayload: null, multipart: false },
});

describe("POST .../attachments (client token handshake)", () => {
  it("signs uploads into the task folder with the shared policy", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const response = await postAttachment(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.client), body: handshake(`tasks/${task.id}/photo.png`) }),
      taskParams(ws, task.id),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.type).toBe("blob.generate-client-token");
    expect(JSON.parse(body.clientToken)).toMatchObject({ addRandomSuffix: true, maximumSizeInBytes: 10 * 1024 * 1024 });
  });

  it("refuses to sign uploads outside the task folder", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const other = await seedTask(ws.project.id);
    const response = await postAttachment(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: handshake(`tasks/${other.id}/photo.png`) }),
      taskParams(ws, task.id),
    );
    expect(response.status).toBe(400);
  });
});

describe("POST .../attachments (registration)", () => {
  it("records a blob after checking it really lives under the task in the store", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const blob = blobOf(task.id);
    vi.mocked(head).mockResolvedValueOnce({ size: blob.size, pathname: blob.pathname, contentType: blob.contentType, url: blob.url } as never);

    const response = await postAttachment(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.client), body: { url: `${blob.url}?download=1`, filename: "Photo.png" } }),
      taskParams(ws, task.id),
    );
    expect(response.status).toBe(201);
    const { attachment } = await response.json();
    expect(attachment).toMatchObject({ taskId: task.id, uploadedBy: ws.client.id, url: blob.url, pathname: blob.pathname, filename: "Photo.png", contentType: "image/png", size: 1234 });
    const events = await db.select({ type: taskEvents.type }).from(taskEvents).where(eq(taskEvents.taskId, task.id));
    expect(events.map((e) => e.type)).toEqual(["attachment_added"]);
  });

  it("rejects URLs off the store, blobs of other tasks, oversized or disallowed files and duplicates", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const other = await seedTask(ws.project.id);
    const cookie = await cookieFor(ws.owner);
    const register = (url: string) =>
      postAttachment(jsonRequest("/x", { method: "POST", cookie, body: { url, filename: "f.png" } }), taskParams(ws, task.id));

    expect((await register(`https://evil.example.com/tasks/${task.id}/f.png`)).status).toBe(400);
    expect((await register(`${STORE}/tasks/${other.id}/f.png`)).status).toBe(400);
    expect(head).not.toHaveBeenCalled();

    const mine = blobOf(task.id, "f.png");
    vi.mocked(head).mockResolvedValueOnce({ ...mine, size: 10 * 1024 * 1024 + 1 } as never);
    expect((await register(mine.url)).status).toBe(400);
    vi.mocked(head).mockResolvedValueOnce({ ...mine, contentType: "text/html" } as never);
    expect((await register(mine.url)).status).toBe(400);
    vi.mocked(head).mockResolvedValueOnce({ ...mine, pathname: `tasks/${other.id}/f.png` } as never);
    expect((await register(mine.url)).status).toBe(400);

    await registerAttachment(task.id, ws.owner.id, mine);
    vi.mocked(head).mockResolvedValueOnce(mine as never);
    expect((await register(mine.url)).status).toBe(409);
    // a different spelling of the same blob is still the same blob
    vi.mocked(head).mockResolvedValueOnce(mine as never);
    expect((await register(`${mine.url}?v=2#x`)).status).toBe(409);
  });

  it("answers 404 when the blob is not in the store", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const { BlobNotFoundError } = await import("@vercel/blob");
    vi.mocked(head).mockRejectedValueOnce(new BlobNotFoundError());
    const response = await postAttachment(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { url: blobOf(task.id).url, filename: "f.png" } }),
      taskParams(ws, task.id),
    );
    expect(response.status).toBe(404);
  });
});

describe("GET .../attachments", () => {
  it("lists the task's attachments for project members only", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    await registerAttachment(task.id, ws.owner.id, blobOf(task.id));
    const response = await listAttachments(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), taskParams(ws, task.id));
    expect(response.status).toBe(200);
    expect((await response.json()).attachments).toHaveLength(1);
    expect((await listAttachments(jsonRequest("/x", { cookie: await cookieFor(ws.outsider) }), taskParams(ws, task.id))).status).toBe(404);
  });
});

describe("DELETE .../attachments/[attachmentId]", () => {
  it("lets the uploader or anyone who may edit the task remove it, and logs it", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id, { status: "in_progress", createdBy: ws.owner.id });
    const byClient = await registerAttachment(task.id, ws.client.id, blobOf(task.id, "a.png"));
    const byOwner = await registerAttachment(task.id, ws.owner.id, blobOf(task.id, "b.png"));

    // client: own upload yes, someone else's on a non-backlog task no
    expect((await deleteAttachment(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(ws.client) }), attachmentParams(ws, task.id, byOwner.id))).status).toBe(403);
    expect((await deleteAttachment(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(ws.client) }), attachmentParams(ws, task.id, byClient.id))).status).toBe(200);
    // contributor may edit the task, so may remove the owner's file
    expect((await deleteAttachment(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(ws.member) }), attachmentParams(ws, task.id, byOwner.id))).status).toBe(200);

    expect(await db.select().from(attachments).where(eq(attachments.taskId, task.id))).toHaveLength(0);
    expect(del).toHaveBeenCalledWith(byClient.url);
    expect(del).toHaveBeenCalledWith(byOwner.url);
    const events = await db.select({ type: taskEvents.type }).from(taskEvents).where(eq(taskEvents.taskId, task.id));
    expect(events.filter((e) => e.type === "attachment_removed")).toHaveLength(2);
  });

  it("is 404 for unknown ids, attachments of other tasks and strangers", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const other = await seedTask(ws.project.id);
    const foreign = await registerAttachment(other.id, ws.owner.id, blobOf(other.id));
    const cookie = await cookieFor(ws.owner);
    expect((await deleteAttachment(jsonRequest("/x", { method: "DELETE", cookie }), attachmentParams(ws, task.id, "nope"))).status).toBe(400);
    expect((await deleteAttachment(jsonRequest("/x", { method: "DELETE", cookie }), attachmentParams(ws, task.id, foreign.id))).status).toBe(404);
    expect((await deleteAttachment(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(ws.outsider) }), attachmentParams(ws, other.id, foreign.id))).status).toBe(404);
  });
});

describe("GET .../attachments/[attachmentId]/file", () => {
  it("streams the blob with safe download headers", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const pdf = await registerAttachment(task.id, ws.owner.id, { ...blobOf(task.id, "r.pdf"), contentType: "application/pdf" });
    const stream = new Blob(["%PDF-1.4"]).stream();
    vi.mocked(get).mockResolvedValueOnce({ statusCode: 200, stream, headers: new Headers(), blob: {} } as never);

    const response = await downloadAttachment(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), attachmentParams(ws, task.id, pdf.id));
    expect(response.status).toBe(200);
    expect(get).toHaveBeenCalledWith(pdf.url, { access: "private" });
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''r.pdf");
    expect(response.headers.get("content-security-policy")).toBe("sandbox; default-src 'none'");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe("%PDF-1.4");
  });

  it("never contacts the store for deleted tasks, foreign attachments or strangers", async () => {
    const ws = await createWorkspace();
    const gone = await seedTask(ws.project.id, { isDeleted: true });
    const task = await seedTask(ws.project.id);
    const onGone = await registerAttachment(gone.id, ws.owner.id, blobOf(gone.id));
    const mine = await registerAttachment(task.id, ws.owner.id, blobOf(task.id));
    const cookie = await cookieFor(ws.owner);

    expect((await downloadAttachment(jsonRequest("/x", { cookie }), attachmentParams(ws, gone.id, onGone.id))).status).toBe(404);
    expect((await downloadAttachment(jsonRequest("/x", { cookie }), attachmentParams(ws, task.id, onGone.id))).status).toBe(404);
    expect((await downloadAttachment(jsonRequest("/x", { cookie: await cookieFor(ws.outsider) }), attachmentParams(ws, task.id, mine.id))).status).toBe(404);
    expect(get).not.toHaveBeenCalled();
  });

  it("never contacts the store for an attachment whose address is not a store URL", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const legacy = await registerAttachment(task.id, ws.owner.id, { ...blobOf(task.id), url: "https://files.example.com/a.png" });

    const response = await downloadAttachment(jsonRequest("/x", { cookie: await cookieFor(ws.owner) }), attachmentParams(ws, task.id, legacy.id));
    expect(response.status).toBe(404);
    expect(get).not.toHaveBeenCalled();
  });

  it("answers 404 when the store no longer has the file", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const mine = await registerAttachment(task.id, ws.owner.id, blobOf(task.id));
    vi.mocked(get).mockResolvedValueOnce(null as never);
    expect((await downloadAttachment(jsonRequest("/x", { cookie: await cookieFor(ws.owner) }), attachmentParams(ws, task.id, mine.id))).status).toBe(404);
  });
});
