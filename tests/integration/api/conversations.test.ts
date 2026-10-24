import { describe, expect, it } from "vitest";
import { GET as listConversations } from "@/app/api/[agencySlug]/conversations/route";
import { DELETE as deleteConversation } from "@/app/api/[agencySlug]/conversations/[id]/route";
import { GET as listMessages } from "@/app/api/[agencySlug]/conversations/[id]/messages/route";
import { appendMessage, ensureConversation, getConversation } from "@/lib/data/conversations";
import { createAgency, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
const agencyParams = (ws: Workspace) => ({ params: Promise.resolve({ agencySlug: ws.agency.slug }) });
const idParams = (ws: Workspace, id: string) => ({ params: Promise.resolve({ agencySlug: ws.agency.slug, id }) });
const uuid = (n: number) => `30000000-0000-4000-a000-00000000000${n}`;

describe("GET /api/[agencySlug]/conversations", () => {
  it("lists the caller's conversations in this agency, newest activity first", async () => {
    const ws = await createWorkspace();
    const elsewhere = await createAgency();
    await ensureConversation(uuid(1), ws.agency.id, ws.client.id);
    await ensureConversation(uuid(2), ws.agency.id, ws.client.id);
    await ensureConversation(uuid(3), ws.agency.id, ws.owner.id);
    await ensureConversation(uuid(4), elsewhere.id, ws.client.id);
    await appendMessage(uuid(1), { id: uuid(5), role: "user", parts: [{ type: "text", text: "hi" }] });

    const response = await listConversations(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), agencyParams(ws));
    expect(response.status).toBe(200);
    const { conversations } = await response.json();
    expect(conversations.map((c: { id: string }) => c.id)).toEqual([uuid(1), uuid(2)]);
    expect(conversations[0]).not.toHaveProperty("userId");
    expect((await listConversations(jsonRequest("/x", { cookie: await cookieFor(ws.outsider) }), agencyParams(ws))).status).toBe(404);
  });
});

describe("GET /api/[agencySlug]/conversations/[id]/messages", () => {
  it("returns stored messages in order for the owner of the conversation only", async () => {
    const ws = await createWorkspace();
    await ensureConversation(uuid(1), ws.agency.id, ws.client.id);
    await appendMessage(uuid(1), { id: uuid(6), role: "user", parts: [{ type: "text", text: "q" }] });
    await appendMessage(uuid(1), { id: uuid(7), role: "assistant", parts: [{ type: "text", text: "a" }] });

    const response = await listMessages(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), idParams(ws, uuid(1)));
    expect(response.status).toBe(200);
    expect((await response.json()).messages).toEqual([
      { id: uuid(6), role: "user", parts: [{ type: "text", text: "q" }] },
      { id: uuid(7), role: "assistant", parts: [{ type: "text", text: "a" }] },
    ]);
    expect((await listMessages(jsonRequest("/x", { cookie: await cookieFor(ws.owner) }), idParams(ws, uuid(1)))).status).toBe(404);
    expect((await listMessages(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), idParams(ws, "nope"))).status).toBe(400);
  });
});

describe("DELETE /api/[agencySlug]/conversations/[id]", () => {
  it("deletes the caller's conversation and nobody else's", async () => {
    const ws = await createWorkspace();
    await ensureConversation(uuid(1), ws.agency.id, ws.client.id);
    await ensureConversation(uuid(2), ws.agency.id, ws.owner.id);
    const cookie = await cookieFor(ws.client);

    expect((await deleteConversation(jsonRequest("/x", { method: "DELETE", cookie }), idParams(ws, uuid(2)))).status).toBe(404);
    expect((await deleteConversation(jsonRequest("/x", { method: "DELETE", cookie }), idParams(ws, uuid(1)))).status).toBe(200);
    expect(await getConversation(ws.agency.id, ws.client.id, uuid(1))).toBeNull();
    expect(await getConversation(ws.agency.id, ws.owner.id, uuid(2))).not.toBeNull();
  });
});
