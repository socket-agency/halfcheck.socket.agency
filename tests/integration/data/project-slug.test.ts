import { describe, expect, it } from "vitest";
import { resolveChatContext } from "@/lib/ai/context";
import { projectFor } from "@/lib/ai/scope";
import { resolveProjectAccess } from "@/lib/data/access";
import {
  createProject as createProjectData,
  deleteProject,
  getProjectBySlug,
  listProjectsForUser,
  updateProject,
} from "@/lib/data/projects";
import { getProject, getWorkspace } from "@/lib/workspace";
import { createProject, createWorkspace } from "../../helpers/factories";

describe("changing a project's slug", () => {
  it("moves the project to the new slug and keeps the old slug leading to it", async () => {
    const { agency, project, owner } = await createWorkspace();

    const renamed = await updateProject(project.id, { slug: "fresh" });

    expect(renamed?.slug).toBe("fresh");
    expect((await getProjectBySlug(agency.id, "fresh"))?.id).toBe(project.id);
    expect(await getProjectBySlug(agency.id, project.slug)).toMatchObject({ id: project.id, slug: "fresh" });
    const access = await resolveProjectAccess(owner.id, agency.slug, project.slug);
    expect(access?.project).toMatchObject({ id: project.id, slug: "fresh" });
  });

  it("lists a project with the slugs that it had before", async () => {
    const { agency, project, owner } = await createWorkspace();
    await updateProject(project.id, { slug: "second" });
    await updateProject(project.id, { slug: "third" });

    const [listed] = await listProjectsForUser(agency.id, owner.id);

    expect(listed.slug).toBe("third");
    expect([...listed.formerSlugs].sort()).toEqual([project.slug, "second"].sort());
  });

  it("refuses a slug that another project of the agency has or had", async () => {
    const { agency, project, owner } = await createWorkspace();
    const other = await createProject(agency.id, { slug: "other" });
    await updateProject(other.id, { slug: "other-renamed" });

    await expect(updateProject(project.id, { slug: "other-renamed" })).rejects.toMatchObject({ code: "conflict" });
    await expect(updateProject(project.id, { slug: "other" })).rejects.toMatchObject({ code: "conflict" });
    await expect(createProjectData(agency.id, { name: "New", slug: "other" }, owner.id)).rejects.toMatchObject({
      code: "conflict",
    });
    expect((await getProjectBySlug(agency.id, project.slug))?.slug).toBe(project.slug);
  });

  it("lets a project take back a slug that it had before", async () => {
    const { agency, project, owner } = await createWorkspace();
    await updateProject(project.id, { slug: "detour" });

    const back = await updateProject(project.id, { slug: project.slug });

    expect(back?.slug).toBe(project.slug);
    const [listed] = await listProjectsForUser(agency.id, owner.id);
    expect(listed.formerSlugs).toEqual(["detour"]);
  });

  it("leaves a former slug free for another agency", async () => {
    const { project } = await createWorkspace();
    await updateProject(project.id, { slug: "moved" });
    const elsewhere = await createWorkspace();

    const taken = await updateProject(elsewhere.project.id, { slug: project.slug });

    expect(taken?.slug).toBe(project.slug);
  });

  it("frees the former slugs when the project is deleted", async () => {
    const { agency, project, owner } = await createWorkspace();
    await updateProject(project.id, { slug: "moved" });
    await deleteProject(project.id);

    const reused = await createProjectData(agency.id, { name: "Again", slug: project.slug }, owner.id);

    expect(reused.slug).toBe(project.slug);
  });
});

describe("a refused or combined change", () => {
  it("leaves no former slug behind when the new slug is refused", async () => {
    const { agency, project, owner } = await createWorkspace();
    const other = await createProject(agency.id, { slug: "other" });

    await expect(updateProject(project.id, { slug: other.slug })).rejects.toMatchObject({ code: "conflict" });

    const listed = await listProjectsForUser(agency.id, owner.id);
    expect(listed.flatMap((p) => p.formerSlugs)).toEqual([]);
  });

  it("gives the same reason whether another project has the slug or had it", async () => {
    const { agency, project } = await createWorkspace();
    const other = await createProject(agency.id, { slug: "other" });
    await updateProject(other.id, { slug: "other-renamed" });
    const reasonFor = (slug: string) => updateProject(project.id, { slug }).then(() => "accepted", (err: Error) => err.message.replace(slug, "…"));

    expect(await reasonFor("other")).toBe(await reasonFor("other-renamed"));
  });

  it("changes the name and the slug in one call", async () => {
    const { project } = await createWorkspace();

    const changed = await updateProject(project.id, { name: "Renamed", slug: "renamed" });

    expect(changed).toMatchObject({ name: "Renamed", slug: "renamed" });
  });
});

describe("a former slug and people without access to the project", () => {
  it("stays hidden from a client of another project and from an outsider", async () => {
    const { agency, client, outsider } = await createWorkspace();
    const hidden = await createProject(agency.id, { slug: "hidden" });
    await updateProject(hidden.id, { slug: "hidden-renamed" });

    expect(await resolveProjectAccess(client.id, agency.slug, "hidden")).toBeNull();
    expect(await resolveProjectAccess(outsider.id, agency.slug, "hidden")).toBeNull();
    const ws = await getWorkspace(client.id, agency.slug);
    expect(await getProject(ws!, "hidden")).toBeNull();
    expect(await resolveChatContext(client.id, agency.slug, "hidden")).toBeNull();
  });
});

describe("a slug that a project had before", () => {
  it("opens the project's pages under its current slug", async () => {
    const { agency, project, owner } = await createWorkspace();
    await updateProject(project.id, { slug: "fresh" });
    const ws = await getWorkspace(owner.id, agency.slug);

    const ctx = await getProject(ws!, project.slug);

    expect(ctx?.project).toMatchObject({ id: project.id, slug: "fresh" });
  });

  it("names the project for the assistant and the MCP server", async () => {
    const { agency, project, owner } = await createWorkspace();
    await updateProject(project.id, { slug: "fresh" });

    const inProject = await resolveChatContext(owner.id, agency.slug, project.slug);
    expect(inProject?.project).toMatchObject({ id: project.id, slug: "fresh" });

    const agencyWide = await resolveChatContext(owner.id, agency.slug);
    expect(projectFor(agencyWide!, project.slug)).toMatchObject({ id: project.id, slug: "fresh" });
    expect(projectFor(agencyWide!, "never-existed")).toEqual({ error: 'Project "never-existed" not found' });
  });
});
