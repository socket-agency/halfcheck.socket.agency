import { describe, expect, it } from "vitest";
import { GET as getProject, PATCH as patchProject } from "@/app/api/[agencySlug]/projects/[projectSlug]/route";
import { GET as listTasks } from "@/app/api/[agencySlug]/[projectSlug]/tasks/route";
import { createProject as seedProject, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

const projectParams = (agencySlug: string, projectSlug: string) => ({ params: Promise.resolve({ agencySlug, projectSlug }) });

describe("PATCH /api/[agencySlug]/projects/[projectSlug] with a new slug", () => {
  it("moves the project and keeps answering under the old slug", async () => {
    const ws = await createWorkspace();
    const cookie = await cookieFor(ws.owner);

    const response = await patchProject(
      jsonRequest("/x", { method: "PATCH", cookie, body: { slug: "fresh" } }),
      projectParams(ws.agency.slug, ws.project.slug),
    );

    expect(response.status).toBe(200);
    expect((await response.json()).project).toMatchObject({ id: ws.project.id, slug: "fresh" });
    const underOldSlug = await getProject(jsonRequest("/x", { cookie }), projectParams(ws.agency.slug, ws.project.slug));
    expect(underOldSlug.status).toBe(200);
    expect((await underOldSlug.json()).project).toMatchObject({ id: ws.project.id, slug: "fresh" });
  });

  it("answers 400 for a reserved or malformed slug and 409 for a slug that is taken", async () => {
    const ws = await createWorkspace();
    const other = await seedProject(ws.agency.id, { slug: "other" });
    const patch = async (slug: string) =>
      patchProject(
        jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.owner), body: { slug } }),
        projectParams(ws.agency.slug, ws.project.slug),
      );

    expect((await patch("settings")).status).toBe(400);
    expect((await patch("Not A Slug")).status).toBe(400);
    const taken = await patch(other.slug);
    expect(taken.status).toBe(409);
    expect((await taken.json()).error).toContain("other");

    await patchProject(
      jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.owner), body: { slug: "other-renamed" } }),
      projectParams(ws.agency.slug, other.slug),
    );
    expect((await patch("other")).status).toBe(409);
  });

  it("keeps answering nested routes under the old slug", async () => {
    const ws = await createWorkspace();
    const cookie = await cookieFor(ws.owner);
    await patchProject(jsonRequest("/x", { method: "PATCH", cookie, body: { slug: "fresh" } }), projectParams(ws.agency.slug, ws.project.slug));

    const tasks = await listTasks(jsonRequest("/x", { cookie }), projectParams(ws.agency.slug, ws.project.slug));

    expect(tasks.status).toBe(200);
  });

  it("answers 404 under a former slug to a person who cannot see the project", async () => {
    const ws = await createWorkspace();
    const hidden = await seedProject(ws.agency.id, { slug: "hidden" });
    await patchProject(
      jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.owner), body: { slug: "hidden-renamed" } }),
      projectParams(ws.agency.slug, hidden.slug),
    );

    const response = await getProject(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), projectParams(ws.agency.slug, "hidden"));

    expect(response.status).toBe(404);
  });

  it("answers 403 for people who cannot edit the project", async () => {
    const ws = await createWorkspace();
    const response = await patchProject(
      jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.client), body: { slug: "fresh" } }),
      projectParams(ws.agency.slug, ws.project.slug),
    );
    expect(response.status).toBe(403);
    const unchanged = await getProject(jsonRequest("/x", { cookie: await cookieFor(ws.owner) }), projectParams(ws.agency.slug, ws.project.slug));
    expect((await unchanged.json()).project.slug).toBe(ws.project.slug);
  });
});
