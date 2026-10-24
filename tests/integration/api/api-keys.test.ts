import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agencies, apiKeys } from "@/db/schema";
import { GET as listKeys, POST as createKey } from "@/app/api/[agencySlug]/api-keys/route";
import { DELETE as revokeKey } from "@/app/api/[agencySlug]/api-keys/[id]/route";
import { createApiKey, findApiKey } from "@/lib/data/api-keys";
import { createAgency, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
const agencyParams = (ws: Workspace) => ({ params: Promise.resolve({ agencySlug: ws.agency.slug }) });
const keyParams = (ws: Workspace, id: string) => ({ params: Promise.resolve({ agencySlug: ws.agency.slug, id }) });

describe("POST /api/[agencySlug]/api-keys", () => {
  it("mints a key scoped to the agency and shows the secret once", async () => {
    const ws = await createWorkspace();
    const response = await createKey(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.member), body: { name: "CLI" } }),
      agencyParams(ws),
    );
    expect(response.status).toBe(201);
    const { key, secret } = await response.json();
    expect(key).toMatchObject({ name: "CLI", agencyId: ws.agency.id, userId: ws.member.id });
    expect(key).not.toHaveProperty("keyHash");
    expect(typeof secret).toBe("string");
    expect(await findApiKey(secret)).toMatchObject({ keyId: key.id, userId: ws.member.id, agencyId: ws.agency.id });

    const listed = await (await listKeys(jsonRequest("/x", { cookie: await cookieFor(ws.member) }), agencyParams(ws))).json();
    expect(listed.keys.map((k: { id: string }) => k.id)).toEqual([key.id]);
    expect(listed.keys[0]).not.toHaveProperty("keyHash");
  });

  it("lets clients create keys only while the agency allows it", async () => {
    const ws = await createWorkspace();
    const cookie = await cookieFor(ws.client);
    const mint = () => createKey(jsonRequest("/x", { method: "POST", cookie, body: { name: "Client key" } }), agencyParams(ws));
    expect((await mint()).status).toBe(201);

    await db.update(agencies).set({ allowClientApiKeys: false }).where(eq(agencies.id, ws.agency.id));
    expect((await mint()).status).toBe(403);
    expect((await listKeys(jsonRequest("/x", { cookie }), agencyParams(ws))).status).toBe(200);
  });

  it("rejects bad input and strangers", async () => {
    const ws = await createWorkspace();
    expect((await createKey(jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { name: "" } }), agencyParams(ws))).status).toBe(400);
    expect((await createKey(jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { name: "x", expiresAt: "tomorrow" } }), agencyParams(ws))).status).toBe(400);
    expect((await createKey(jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.outsider), body: { name: "x" } }), agencyParams(ws))).status).toBe(404);
  });
});

describe("GET /api/[agencySlug]/api-keys", () => {
  it("shows only the caller's keys in this agency", async () => {
    const ws = await createWorkspace();
    const elsewhere = await createAgency();
    const mine = await createApiKey(ws.agency.id, ws.owner.id, { name: "mine" });
    await createApiKey(ws.agency.id, ws.member.id, { name: "theirs" });
    await createApiKey(elsewhere.id, ws.owner.id, { name: "other agency" });

    const { keys } = await (await listKeys(jsonRequest("/x", { cookie: await cookieFor(ws.owner) }), agencyParams(ws))).json();
    expect(keys.map((k: { id: string }) => k.id)).toEqual([mine.key.id]);
  });
});

describe("DELETE /api/[agencySlug]/api-keys/[id]", () => {
  it("revokes the caller's own key only", async () => {
    const ws = await createWorkspace();
    const mine = await createApiKey(ws.agency.id, ws.owner.id, { name: "mine" });
    const theirs = await createApiKey(ws.agency.id, ws.member.id, { name: "theirs" });
    const cookie = await cookieFor(ws.owner);

    expect((await revokeKey(jsonRequest("/x", { method: "DELETE", cookie }), keyParams(ws, "nope"))).status).toBe(400);
    expect((await revokeKey(jsonRequest("/x", { method: "DELETE", cookie }), keyParams(ws, theirs.key.id))).status).toBe(404);
    expect((await revokeKey(jsonRequest("/x", { method: "DELETE", cookie }), keyParams(ws, mine.key.id))).status).toBe(200);
    expect(await findApiKey(mine.raw)).toBeNull();
    expect(await db.select().from(apiKeys)).toHaveLength(1);
  });

  it("still lets a client revoke a key after client keys were switched off", async () => {
    const ws = await createWorkspace();
    const key = await createApiKey(ws.agency.id, ws.client.id, { name: "old" });
    await db.update(agencies).set({ allowClientApiKeys: false }).where(eq(agencies.id, ws.agency.id));
    expect((await revokeKey(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(ws.client) }), keyParams(ws, key.key.id))).status).toBe(200);
  });
});
