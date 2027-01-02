import { describe, expect, it } from "vitest";
import { createAgencySchema, updateAgencySchema } from "@/lib/schemas/agency";
import { createApiKeySchema } from "@/lib/schemas/api-key";
import { changePasswordSchema, loginSchema, updateProfileSchema } from "@/lib/schemas/auth";
import { createCommentSchema } from "@/lib/schemas/comment";
import { createFeatureSchema, updateFeatureSchema } from "@/lib/schemas/feature";
import {
  addAgencyMemberSchema,
  addProjectMemberSchema,
  updateAgencyMemberSchema,
  acceptInviteSchema,
} from "@/lib/schemas/member";
import { createProjectSchema, updateProjectSchema } from "@/lib/schemas/project";
import { createRepositorySchema, updateRepositorySchema } from "@/lib/schemas/repository";
import { startSessionSchema } from "@/lib/schemas/session";
import {
  agentCreateTaskSchema,
  agentUpdateTaskSchema,
  createTaskSchema,
  moveTaskSchema,
  taskFiltersSchema,
  updateTaskSchema,
} from "@/lib/schemas/task";

const UUID = "10000000-0000-4000-a000-000000000001";

describe("createTaskSchema", () => {
  it("trims the title and applies defaults", () => {
    const task = createTaskSchema.parse({ title: "  Ship it  " });
    expect(task).toEqual({
      title: "Ship it",
      status: "backlog",
      priority: "medium",
    });
  });

  it("enforces the title bounds", () => {
    expect(createTaskSchema.safeParse({ title: "" }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "   " }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "x".repeat(500) }).success).toBe(true);
    expect(createTaskSchema.safeParse({ title: "x".repeat(501) }).success).toBe(false);
  });

  it("caps the description and allows clearing it", () => {
    expect(createTaskSchema.safeParse({ title: "t", description: "x".repeat(10_001) }).success).toBe(
      false,
    );
    expect(createTaskSchema.parse({ title: "t", description: null }).description).toBeNull();
  });

  it("accepts only real YYYY-MM-DD due dates", () => {
    expect(createTaskSchema.parse({ title: "t", dueDate: "2026-12-31" }).dueDate).toBe("2026-12-31");
    for (const bad of ["2026-1-5", "31/12/2026", "2026-02-30", "2026-13-01", "tomorrow"]) {
      expect(createTaskSchema.safeParse({ title: "t", dueDate: bad }).success, bad).toBe(false);
    }
  });

  it("requires UUIDs for people and validates the enums", () => {
    expect(createTaskSchema.safeParse({ title: "t", assignedTo: "jane" }).success).toBe(false);
    expect(createTaskSchema.parse({ title: "t", assignedTo: UUID, reviewerId: null })).toMatchObject({
      assignedTo: UUID,
      reviewerId: null,
    });
    expect(createTaskSchema.safeParse({ title: "t", status: "archived" }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "t", team: "vendor" }).success).toBe(false);
    expect(createTaskSchema.parse({ title: "t", team: "client" }).team).toBe("client");
  });

  it("takes the id of a feature, or null for none", () => {
    expect(createTaskSchema.parse({ title: "t", featureId: UUID }).featureId).toBe(UUID);
    expect(createTaskSchema.parse({ title: "t", featureId: null }).featureId).toBeNull();
    expect(createTaskSchema.safeParse({ title: "t", featureId: "login" }).success).toBe(false);
  });

  it("takes the id of a session from an agent only, or null for none", () => {
    expect(agentCreateTaskSchema.parse({ title: "t", sessionId: UUID }).sessionId).toBe(UUID);
    expect(agentUpdateTaskSchema.parse({ sessionId: null })).toEqual({ sessionId: null });
    expect(agentCreateTaskSchema.safeParse({ title: "t", sessionId: "search" }).success).toBe(false);
    expect(createTaskSchema.parse({ title: "t", sessionId: UUID })).not.toHaveProperty("sessionId");
    expect(updateTaskSchema.parse({ sessionId: UUID })).toEqual({});
  });

  it("drops unknown fields such as position", () => {
    expect(createTaskSchema.parse({ title: "t", position: 5 })).not.toHaveProperty("position");
  });
});

describe("updateTaskSchema", () => {
  it("takes the id of a repository, or null to clear it", () => {
    expect(updateTaskSchema.parse({ repositoryId: UUID })).toEqual({ repositoryId: UUID });
    expect(updateTaskSchema.parse({ repositoryId: null })).toEqual({ repositoryId: null });
    expect(updateTaskSchema.safeParse({ repositoryId: "api" }).success).toBe(false);
  });

  it("takes the id of a feature, or null to clear it", () => {
    expect(updateTaskSchema.parse({ featureId: UUID })).toEqual({ featureId: UUID });
    expect(updateTaskSchema.parse({ featureId: null })).toEqual({ featureId: null });
    expect(updateTaskSchema.safeParse({ featureId: "login" }).success).toBe(false);
  });

  it("takes one line of at most 200 characters on why a task is not live yet", () => {
    expect(updateTaskSchema.parse({ deployNote: " No access " })).toEqual({ deployNote: "No access" });
    expect(updateTaskSchema.safeParse({ deployNote: "x".repeat(200) }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ deployNote: "x".repeat(201) }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ deployNote: "No access\nto the server" }).success).toBe(false);
  });

  it("takes the reviews of a task one by one, and only the three known reviews", () => {
    expect(updateTaskSchema.parse({ reviews: { fable: true } })).toEqual({ reviews: { fable: true } });
    expect(updateTaskSchema.parse({ reviews: { human: true, opus: false } })).toEqual({
      reviews: { human: true, opus: false },
    });
    expect(updateTaskSchema.safeParse({ reviews: { gemini: true } }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ reviews: { fable: "yes" } }).success).toBe(false);
    expect(moveTaskSchema.parse({ status: "in_review", afterId: null, reviews: { opus: true } }).reviews).toEqual({
      opus: true,
    });
  });

  it("makes every field optional but still validated", () => {
    expect(updateTaskSchema.parse({})).toEqual({});
    expect(updateTaskSchema.parse({ priority: "urgent" })).toEqual({ priority: "urgent" });
    expect(updateTaskSchema.safeParse({ title: "" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ dueDate: "soon" }).success).toBe(false);
  });

  it("has no position or status-reorder fields; moves go through moveTaskSchema", () => {
    expect(updateTaskSchema.parse({ position: 3 })).toEqual({});
  });
});

describe("moveTaskSchema", () => {
  it("needs a status and a nullable afterId", () => {
    expect(moveTaskSchema.parse({ status: "todo", afterId: null })).toEqual({
      status: "todo",
      afterId: null,
    });
    expect(moveTaskSchema.parse({ status: "done", afterId: UUID }).afterId).toBe(UUID);
    expect(moveTaskSchema.safeParse({ status: "todo" }).success).toBe(false);
    expect(moveTaskSchema.safeParse({ status: "todo", afterId: "first" }).success).toBe(false);
  });
});

describe("taskFiltersSchema", () => {
  it("splits comma-separated lists, trims, dedupes and validates members", () => {
    const filters = taskFiltersSchema.parse({
      status: "todo, in_progress,todo",
      priority: "high",
      team: "client",
      assignedTo: `${UUID},none`,
      projectId: UUID,
    });
    expect(filters.status).toEqual(["todo", "in_progress"]);
    expect(filters.priority).toEqual(["high"]);
    expect(filters.team).toEqual(["client"]);
    expect(filters.assignedTo).toEqual([UUID, "none"]);
    expect(filters.projectId).toEqual([UUID]);
    expect(taskFiltersSchema.safeParse({ status: "todo,bogus" }).success).toBe(false);
  });

  it("accepts arrays as well as strings", () => {
    expect(taskFiltersSchema.parse({ status: ["todo", "done"] }).status).toEqual(["todo", "done"]);
  });

  it("reads overdue as a flag and search as bounded text", () => {
    expect(taskFiltersSchema.parse({ overdue: "1" }).overdue).toBe(true);
    expect(taskFiltersSchema.parse({ overdue: "true" }).overdue).toBe(true);
    expect(taskFiltersSchema.parse({ overdue: "0" }).overdue).toBe(false);
    expect(taskFiltersSchema.parse({}).overdue).toBe(false);
    expect(taskFiltersSchema.parse({ search: "  hero " }).search).toBe("hero");
    expect(taskFiltersSchema.safeParse({ search: "x".repeat(201) }).success).toBe(false);
  });

  it("reads the reviews that a task must still owe, and only the three known reviews", () => {
    expect(taskFiltersSchema.parse({ reviewOwed: "fable,opus" }).reviewOwed).toEqual(["fable", "opus"]);
    expect(taskFiltersSchema.parse({}).reviewOwed).toBeUndefined();
    expect(taskFiltersSchema.safeParse({ reviewOwed: "gemini" }).success).toBe(false);
  });

  it("whitelists sort fields and defaults the order", () => {
    expect(taskFiltersSchema.parse({})).toMatchObject({ sort: "position", order: "asc" });
    expect(taskFiltersSchema.parse({ sort: "dueDate", order: "desc" })).toMatchObject({
      sort: "dueDate",
      order: "desc",
    });
    expect(taskFiltersSchema.safeParse({ sort: "password" }).success).toBe(false);
  });

  it("treats empty strings as absent", () => {
    const filters = taskFiltersSchema.parse({ status: "", search: "", overdue: "" });
    expect(filters.status).toBeUndefined();
    expect(filters.search).toBeUndefined();
    expect(filters.overdue).toBe(false);
  });
});

describe("agency schemas", () => {
  it("creates with a trimmed name and a validated slug", () => {
    expect(createAgencySchema.parse({ name: " Acme ", slug: "acme" })).toEqual({
      name: "Acme",
      slug: "acme",
    });
    expect(createAgencySchema.safeParse({ name: "Acme", slug: "api" }).success).toBe(false);
    expect(createAgencySchema.safeParse({ name: "", slug: "acme" }).success).toBe(false);
    expect(createAgencySchema.safeParse({ name: "x".repeat(101), slug: "acme" }).success).toBe(false);
  });

  it("updates name and client-key policy only", () => {
    expect(updateAgencySchema.parse({ name: "New", allowClientApiKeys: false })).toEqual({
      name: "New",
      allowClientApiKeys: false,
    });
    expect(updateAgencySchema.parse({ slug: "other" })).toEqual({});
  });
});

describe("project schemas", () => {
  it("creates with name, slug and optional description", () => {
    expect(
      createProjectSchema.parse({ name: "Site", slug: "site", description: null }),
    ).toEqual({ name: "Site", slug: "site", description: null });
    expect(createProjectSchema.safeParse({ name: "Site", slug: "settings" }).success).toBe(false);
    expect(
      createProjectSchema.safeParse({ name: "Site", slug: "site", description: "x".repeat(2001) })
        .success,
    ).toBe(false);
  });

  it("updates name, description and status", () => {
    expect(updateProjectSchema.parse({ status: "archived" })).toEqual({ status: "archived" });
    expect(updateProjectSchema.safeParse({ status: "deleted" }).success).toBe(false);
  });
});

describe("member schemas", () => {
  it("lowercases and trims the email", () => {
    expect(addAgencyMemberSchema.parse({ email: "  Jane@Example.COM ", role: "member" })).toEqual({
      email: "jane@example.com",
      role: "member",
    });
  });

  it("validates the role per membership kind", () => {
    expect(addAgencyMemberSchema.safeParse({ email: "a@b.co", role: "manager" }).success).toBe(false);
    expect(addProjectMemberSchema.safeParse({ email: "a@b.co", role: "owner" }).success).toBe(false);
    expect(addProjectMemberSchema.parse({ email: "a@b.co", role: "client" }).role).toBe("client");
    expect(updateAgencyMemberSchema.parse({ role: "owner" })).toEqual({ role: "owner" });
  });

  it("refuses a name or password sent along with a member to add", () => {
    expect(addAgencyMemberSchema.safeParse({ email: "a@b.co", role: "member", name: "Carol" }).success).toBe(false);
    expect(
      addProjectMemberSchema.safeParse({ email: "a@b.co", role: "client", name: "Carol", password: "secret-123" }).success,
    ).toBe(false);
  });

  it("applies the password policy to the account that an invited person sets up", () => {
    expect(acceptInviteSchema.parse({ token: "t", name: " Carol ", password: "secret-123" })).toEqual({
      token: "t",
      name: "Carol",
      password: "secret-123",
    });
    expect(acceptInviteSchema.safeParse({ token: "t", name: "Carol", password: "short" }).success).toBe(false);
    expect(acceptInviteSchema.safeParse({ token: "t", name: "" }).success).toBe(false);
    expect(acceptInviteSchema.safeParse({ name: "Carol", password: "secret-123" }).success).toBe(false);
    expect(acceptInviteSchema.safeParse({ token: "t" }).success).toBe(false);
  });
});

describe("api key and comment schemas", () => {
  it("creates keys with a name and optional ISO expiry", () => {
    expect(createApiKeySchema.parse({ name: "CI" })).toEqual({ name: "CI" });
    expect(createApiKeySchema.parse({ name: "CI", expiresAt: "2030-01-01T00:00:00.000Z" }).expiresAt).toBe(
      "2030-01-01T00:00:00.000Z",
    );
    expect(createApiKeySchema.safeParse({ name: "CI", expiresAt: "next year" }).success).toBe(false);
    expect(createApiKeySchema.safeParse({ name: "", role: "owner" }).success).toBe(false);
  });

  it("bounds comment bodies", () => {
    expect(createCommentSchema.parse({ body: " hi " })).toEqual({ body: "hi" });
    expect(createCommentSchema.safeParse({ body: "  " }).success).toBe(false);
    expect(createCommentSchema.safeParse({ body: "x".repeat(5001) }).success).toBe(false);
  });
});

describe("auth schemas", () => {
  it("normalises the login email and requires a password", () => {
    expect(loginSchema.parse({ email: "  Bob@X.Test ", password: "pw" })).toEqual({ email: "bob@x.test", password: "pw" });
    expect(loginSchema.safeParse({ email: "bob@x.test", password: "" }).success).toBe(false);
  });

  it("accepts a new name and nothing else", () => {
    expect(updateProfileSchema.safeParse({ name: "New" }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ email: "new@x.test" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ name: "New", email: "new@x.test", currentPassword: "pw" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
  });

  it("enforces the password policy on the new password", () => {
    expect(changePasswordSchema.safeParse({ currentPassword: "a", newPassword: "short" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ currentPassword: "a", newPassword: "long enough" }).success).toBe(true);
  });
});

describe("repository schemas", () => {
  it("trim the name and keep it between 1 and 60 characters", () => {
    expect(createRepositorySchema.parse({ name: "  iOS app " })).toEqual({ name: "iOS app" });
    expect(createRepositorySchema.safeParse({ name: "x".repeat(60) }).success).toBe(true);
    for (const name of ["", "   ", "x".repeat(61)]) {
      expect(createRepositorySchema.safeParse({ name }).success).toBe(false);
      expect(updateRepositorySchema.safeParse({ name }).success).toBe(false);
    }
  });

  it("read an emptied remote field as no remote", () => {
    expect(createRepositorySchema.parse({ name: "API", remote: "  " })).toEqual({ name: "API", remote: null });
    expect(updateRepositorySchema.parse({ remote: "" })).toEqual({ remote: null });
  });

  it("refuse the name of the built-in entry for tasks without a repository", () => {
    for (const name of ["General", " general ", "GENERAL"]) {
      expect(createRepositorySchema.safeParse({ name }).success).toBe(false);
      expect(updateRepositorySchema.safeParse({ name }).success).toBe(false);
    }
  });

  it("let an update name only what changes, and clear the remote", () => {
    expect(updateRepositorySchema.parse({ remote: null })).toEqual({ remote: null });
    expect(updateRepositorySchema.parse({ name: "API" })).toEqual({ name: "API" });
  });
});

describe("feature schemas", () => {
  it("trim the name and keep it between 1 and 60 characters", () => {
    expect(createFeatureSchema.parse({ name: "  Offline mode " })).toEqual({ name: "Offline mode" });
    expect(createFeatureSchema.safeParse({ name: "x".repeat(60) }).success).toBe(true);
    for (const name of ["", "   ", "x".repeat(61)]) {
      expect(createFeatureSchema.safeParse({ name }).success).toBe(false);
      expect(updateFeatureSchema.safeParse({ name }).success).toBe(false);
    }
  });

  it("refuse the name of the built-in entry for tasks without a feature", () => {
    for (const name of ["No feature", " no feature ", "NO FEATURE"]) {
      expect(createFeatureSchema.safeParse({ name }).success).toBe(false);
      expect(updateFeatureSchema.safeParse({ name }).success).toBe(false);
    }
  });

  it("let an update name only what changes, and say finished only with true or false", () => {
    expect(updateFeatureSchema.parse({ name: " Search " })).toEqual({ name: "Search" });
    expect(updateFeatureSchema.parse({ finished: true })).toEqual({ finished: true });
    expect(updateFeatureSchema.safeParse({ finished: null }).success).toBe(false);
    expect(updateFeatureSchema.safeParse({ finished: "yes" }).success).toBe(false);
  });
});

describe("startSessionSchema", () => {
  it("needs only a name, and trims it", () => {
    expect(startSessionSchema.parse({ name: "  Build sessions " })).toEqual({ name: "Build sessions" });
  });

  it("keeps where the session runs and how to resume it", () => {
    const session = { name: "s", claudeSessionId: UUID, directory: "/repos/app", host: "laptop", repositoryId: UUID };
    expect(startSessionSchema.parse(session)).toEqual(session);
  });

  it("bounds the name, the directory and the host", () => {
    const accepts = (fields: object) => startSessionSchema.safeParse({ name: "s", ...fields }).success;
    for (const [field, longest] of Object.entries({ name: 200, directory: 500, host: 200 })) {
      const ofLength = (length: number) => ({ [field]: "/".repeat(field === "directory" ? 1 : 0).padEnd(length, "x") });
      expect(accepts(ofLength(longest)), field).toBe(true);
      expect(accepts(ofLength(longest + 1)), field).toBe(false);
      expect(accepts({ [field]: "  " }), field).toBe(false);
    }
  });

  it("takes only an absolute path that is safe to put into a command", () => {
    const accepts = (directory: string) => startSessionSchema.safeParse({ name: "s", directory }).success;
    for (const path of ["/", "/Users/jane/My Projects/app (new)", "C:\\repos\\app", "d:\\"]) expect(accepts(path), path).toBe(true);
    for (const path of ["repos/app", "~/repos", "../app", "-rf", "C:repos"]) expect(accepts(path), path).toBe(false);
    for (const unsafe of ["`", "$", ";", "&", "|", "<", ">", "'", '"', "\n", "\r", "\t", "\0", "\u001b", "\u0085"]) {
      expect(accepts(`/repos/${unsafe}app`), JSON.stringify(unsafe)).toBe(false);
    }
  });

  it("takes only a plain host name", () => {
    const accepts = (host: string) => startSessionSchema.safeParse({ name: "s", host }).success;
    for (const host of ["laptop", "Janes-MacBook.local", "10.0.0.7"]) expect(accepts(host), host).toBe(true);
    for (const host of ["-oProxyCommand", "my laptop", "a;b", "jane@laptop", "a\nb"]) expect(accepts(host), host).toBe(false);
  });

  it("refuses control characters in the name", () => {
    for (const name of ["a\nb", "a\u001b[31mb", "a\0b"]) expect(startSessionSchema.safeParse({ name }).success, JSON.stringify(name)).toBe(false);
    expect(startSessionSchema.safeParse({ name: "Søk & filter: `q`" }).success).toBe(true);
  });

  it("refuses characters that a person cannot see in the name, the directory and the host", () => {
    for (const invisible of ["\u202e", "\u200b", "\u{e0041}"]) {
      for (const fields of [{ name: `a${invisible}b` }, { directory: `/repos/a${invisible}b` }, { host: `a${invisible}b` }]) {
        expect(startSessionSchema.safeParse({ name: "s", ...fields }).success, JSON.stringify(fields)).toBe(false);
      }
    }
  });

  it("refuses a Claude Code session id or a repository id that is not a UUID", () => {
    expect(startSessionSchema.safeParse({ name: "s", claudeSessionId: "latest" }).success).toBe(false);
    expect(startSessionSchema.safeParse({ name: "s", repositoryId: "website" }).success).toBe(false);
  });
});
