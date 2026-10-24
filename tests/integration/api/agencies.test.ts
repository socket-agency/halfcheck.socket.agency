import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agencyMembers } from "@/db/schema";
import { GET as listAgencies, POST as createAgency } from "@/app/api/agencies/route";
import { GET as getAgency, PATCH as patchAgency } from "@/app/api/[agencySlug]/route";
import { createAgency as seedAgency, createProject, createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

const params = (agencySlug: string) => ({ params: Promise.resolve({ agencySlug }) });

describe("GET /api/agencies", () => {
  it("lists the agencies the caller can open, without secrets", async () => {
    const ws = await createWorkspace();
    await seedAgency({ name: "Unrelated" });
    const response = await listAgencies(jsonRequest("/api/agencies", { cookie: await cookieFor(ws.client) }));
    expect(response.status).toBe(200);
    const { agencies } = await response.json();
    expect(agencies).toEqual([expect.objectContaining({ id: ws.agency.id, slug: ws.agency.slug, agencyRole: null })]);
    expect(agencies[0]).not.toHaveProperty("anthropicApiKey");
    expect((await listAgencies(jsonRequest("/api/agencies"))).status).toBe(401);
  });
});

describe("POST /api/agencies", () => {
  it("creates an agency owned by any signed-in user", async () => {
    const user = await createUser();
    const response = await createAgency(
      jsonRequest("/api/agencies", { method: "POST", cookie: await cookieFor(user), body: { name: "Acme", slug: "acme" } }),
    );
    expect(response.status).toBe(201);
    const { agency } = await response.json();
    expect(agency).toMatchObject({ name: "Acme", slug: "acme", allowClientApiKeys: true });
    expect(agency).not.toHaveProperty("anthropicApiKey");
    const [membership] = await db.select().from(agencyMembers).where(eq(agencyMembers.agencyId, agency.id));
    expect(membership).toMatchObject({ userId: user.id, role: "owner" });
  });

  it("rejects reserved and malformed slugs with 400 and taken slugs with 409", async () => {
    const user = await createUser();
    const cookie = await cookieFor(user);
    const post = (body: unknown) => createAgency(jsonRequest("/api/agencies", { method: "POST", cookie, body }));
    expect((await post({ name: "x", slug: "login" })).status).toBe(400);
    expect((await post({ name: "x", slug: "Bad Slug" })).status).toBe(400);
    expect((await post({ name: "", slug: "fine" })).status).toBe(400);
    await seedAgency({ slug: "taken" });
    const taken = await post({ name: "x", slug: "taken" });
    expect(taken.status).toBe(409);
    expect((await taken.json()).error).toMatch(/taken/);
    expect((await createAgency(jsonRequest("/api/agencies", { method: "POST", body: { name: "x", slug: "y" } }))).status).toBe(401);
  });
});

describe("GET /api/[agencySlug]", () => {
  it("returns the agency, the caller's role and the projects they can see", async () => {
    const ws = await createWorkspace();
    const hidden = await createProject(ws.agency.id, { name: "Hidden" });
    const response = await getAgency(jsonRequest(`/api/${ws.agency.slug}`, { cookie: await cookieFor(ws.client) }), params(ws.agency.slug));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.agency.id).toBe(ws.agency.id);
    expect(body.agencyRole).toBeNull();
    expect(body.projects.map((p: { id: string; role: string }) => [p.id, p.role])).toEqual([[ws.project.id, "client"]]);
    expect(body.agency).not.toHaveProperty("anthropicApiKey");

    const staff = await getAgency(jsonRequest(`/api/${ws.agency.slug}`, { cookie: await cookieFor(ws.owner) }), params(ws.agency.slug));
    expect((await staff.json()).projects.map((p: { id: string }) => p.id).sort()).toEqual([ws.project.id, hidden.id].sort());
  });

  it("answers 404 for non-members and unknown slugs", async () => {
    const ws = await createWorkspace();
    expect((await getAgency(jsonRequest("/api/x", { cookie: await cookieFor(ws.outsider) }), params(ws.agency.slug))).status).toBe(404);
    expect((await getAgency(jsonRequest("/api/x", { cookie: await cookieFor(ws.owner) }), params("nope"))).status).toBe(404);
  });
});

describe("PATCH /api/[agencySlug]", () => {
  it("lets the owner rename the agency and toggle client API keys", async () => {
    const ws = await createWorkspace();
    const response = await patchAgency(
      jsonRequest("/api/x", { method: "PATCH", cookie: await cookieFor(ws.owner), body: { name: "Acme Inc", allowClientApiKeys: false } }),
      params(ws.agency.slug),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).agency).toMatchObject({ name: "Acme Inc", allowClientApiKeys: false, slug: ws.agency.slug });
  });

  it("answers 403 for members and clients, 404 for outsiders, 400 for bad input", async () => {
    const ws = await createWorkspace();
    const patch = async (user: typeof ws.owner, body: unknown) =>
      patchAgency(jsonRequest("/api/x", { method: "PATCH", cookie: await cookieFor(user), body }), params(ws.agency.slug));
    expect((await patch(ws.member, { name: "x" })).status).toBe(403);
    expect((await patch(ws.client, { name: "x" })).status).toBe(403);
    expect((await patch(ws.outsider, { name: "x" })).status).toBe(404);
    expect((await patch(ws.owner, { name: "" })).status).toBe(400);
    expect((await patch(ws.owner, { slug: "new" })).status).toBe(200);
    expect((await patch(ws.owner, { slug: "new" }).then((r) => r.json())).agency.slug).toBe(ws.agency.slug);
  });
});
