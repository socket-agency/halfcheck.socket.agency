import { describe, expect, it } from "vitest";
import { getProject, getWorkspace } from "@/lib/workspace";
import { addAgencyMember, addProjectMember, createAgency, createFeature, createProject, createRepository, createSession, createWorkspace } from "../helpers/factories";

describe("getWorkspace", () => {
  it("gives agency staff every project, their agency role and the agencies they can switch to", async () => {
    const { agency, project, owner } = await createWorkspace();
    const other = await createAgency({ name: "Pixel", slug: "pixel" });
    await addAgencyMember(other.id, owner.id, "member");
    await createProject(agency.id, { name: "Second", slug: "second" });

    const ws = await getWorkspace(owner.id, agency.slug);

    expect(ws).not.toBeNull();
    expect(ws?.agency.id).toBe(agency.id);
    expect(ws?.agencyRole).toBe("owner");
    expect(ws?.role).toBe("owner");
    expect(ws?.projects.map((p) => p.slug).sort()).toEqual(["second", project.slug].sort());
    expect(ws?.agencies.map((a) => a.slug).sort()).toEqual([agency.slug, "pixel"].sort());
  });

  it("gives a client only their projects and a client role", async () => {
    const { agency, project, client } = await createWorkspace();
    await createProject(agency.id, { name: "Hidden", slug: "hidden" });

    const ws = await getWorkspace(client.id, agency.slug);

    expect(ws?.agencyRole).toBeNull();
    expect(ws?.role).toBe("client");
    expect(ws?.projects.map((p) => p.id)).toEqual([project.id]);
  });

  it("lists the repositories of every project that the person sees, in their order", async () => {
    const { agency, project, owner, client } = await createWorkspace();
    const hidden = await createProject(agency.id, { name: "Hidden", slug: "hidden" });
    await createProject(agency.id, { name: "Plain", slug: "plain" });
    await createRepository(project.id, { name: "Web", position: 2 });
    await createRepository(project.id, { name: "iOS", position: 1 });
    await createRepository(hidden.id, { name: "Secret" });
    const namesFor = async (userId: string) =>
      Object.fromEntries((await getWorkspace(userId, agency.slug))!.projects.map((p) => [p.slug, p.repositories.map((r) => r.name)]));

    expect(await namesFor(owner.id)).toEqual({ [project.slug]: ["iOS", "Web"], hidden: ["Secret"], plain: [] });
    expect(await namesFor(client.id)).toEqual({ [project.slug]: ["iOS", "Web"] });
  });

  it("lists the features of every project that the person sees, finished features included, in their order", async () => {
    const { agency, project, owner, client } = await createWorkspace();
    const hidden = await createProject(agency.id, { name: "Hidden", slug: "hidden" });
    await createFeature(project.id, { name: "Search", position: 2 });
    await createFeature(project.id, { name: "Checkout", position: 1, finishedAt: new Date() });
    await createFeature(hidden.id, { name: "Secret" });
    const namesFor = async (userId: string) =>
      Object.fromEntries((await getWorkspace(userId, agency.slug))!.projects.map((p) => [p.slug, p.features.map((f) => f.name)]));

    expect(await namesFor(owner.id)).toEqual({ [project.slug]: ["Checkout", "Search"], hidden: ["Secret"] });
    expect(await namesFor(client.id)).toEqual({ [project.slug]: ["Checkout", "Search"] });
  });

  it("lists the sessions of every project on which the person may see sessions, ended sessions included", async () => {
    const { agency, project, owner, client } = await createWorkspace();
    const worked = await createProject(agency.id, { name: "Worked", slug: "worked" });
    await addProjectMember(worked.id, client.id, "contributor");
    await createSession(project.id, owner.id, { name: "Hidden from the client" });
    await createSession(worked.id, owner.id, { name: "Old", endedAt: new Date() });
    await createSession(worked.id, owner.id, { name: "Search" });
    const namesFor = async (userId: string) =>
      Object.fromEntries((await getWorkspace(userId, agency.slug))!.projects.map((p) => [p.slug, p.sessions.map((s) => s.name)]));

    expect(await namesFor(owner.id)).toEqual({ [project.slug]: ["Hidden from the client"], worked: ["Search", "Old"] });
    expect(await namesFor(client.id)).toEqual({ [project.slug]: [], worked: ["Search", "Old"] });
  });

  it("is null for people outside the agency", async () => {
    const { agency, outsider } = await createWorkspace();
    expect(await getWorkspace(outsider.id, agency.slug)).toBeNull();
    expect(await getWorkspace(outsider.id, "nope")).toBeNull();
  });
});

describe("getProject", () => {
  it("returns the project with its role and members", async () => {
    const { agency, project, owner, member, client } = await createWorkspace();
    const ws = await getWorkspace(owner.id, agency.slug);

    const ctx = await getProject(ws!, project.slug);

    expect(ctx?.project.id).toBe(project.id);
    expect(ctx?.role).toBe("owner");
    expect(ctx?.members.map((m) => m.userId).sort()).toEqual([owner.id, member.id, client.id].sort());
    expect(ctx?.people.agencyTeam.map((p) => p.id).sort()).toEqual([owner.id, member.id].sort());
    expect(ctx?.people.clients.map((p) => p.id)).toEqual([client.id]);
  });

  it("is null for projects the user cannot see", async () => {
    const { agency, client } = await createWorkspace();
    await createProject(agency.id, { name: "Hidden", slug: "hidden" });
    const ws = await getWorkspace(client.id, agency.slug);

    expect(await getProject(ws!, "hidden")).toBeNull();
    expect(await getProject(ws!, "missing")).toBeNull();
  });
});
