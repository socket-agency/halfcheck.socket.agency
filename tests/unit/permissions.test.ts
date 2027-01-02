import { describe, expect, it } from "vitest";
import { taskStatuses } from "@/db/schema";
import {
  agencyWideRole,
  CLIENT_EDITABLE_FIELDS,
  allowedCreateStatus,
  canChangeStatus,
  canCreateInColumn,
  canCreateProject,
  canDeleteAttachment,
  canDeleteProject,
  canDeleteTask,
  canEditProject,
  canEditTask,
  canEndSession,
  canManageAgency,
  canManageApiKeys,
  canManageFeatures,
  canManageProjectMembers,
  canManageRepositories,
  canReorder,
  canTakeOverSession,
  canViewDashboard,
  effectiveRole,
  filterClientUpdates,
  isAgencyStaff,
  seesSessions,
  type EffectiveRole,
} from "@/lib/permissions";

const ROLES: EffectiveRole[] = ["owner", "manager", "member", "contributor", "client"];

describe("effectiveRole", () => {
  it("is the agency role for owners and members without a project role", () => {
    expect(effectiveRole({ agencyRole: "owner", projectRole: null })).toBe("owner");
    expect(effectiveRole({ agencyRole: "member", projectRole: null })).toBe("member");
  });

  it("keeps an owner an owner whatever the project role says", () => {
    expect(effectiveRole({ agencyRole: "owner", projectRole: "client" })).toBe("owner");
    expect(effectiveRole({ agencyRole: "owner", projectRole: "manager" })).toBe("owner");
  });

  it("lifts an agency member to manager on projects they manage, never lower", () => {
    expect(effectiveRole({ agencyRole: "member", projectRole: "manager" })).toBe("manager");
    expect(effectiveRole({ agencyRole: "member", projectRole: "contributor" })).toBe("member");
    expect(effectiveRole({ agencyRole: "member", projectRole: "client" })).toBe("member");
  });

  it("uses the project role for people outside the agency", () => {
    expect(effectiveRole({ agencyRole: null, projectRole: "manager" })).toBe("manager");
    expect(effectiveRole({ agencyRole: null, projectRole: "contributor" })).toBe("contributor");
    expect(effectiveRole({ agencyRole: null, projectRole: "client" })).toBe("client");
  });

  it("is null without any membership", () => {
    expect(effectiveRole({ agencyRole: null, projectRole: null })).toBeNull();
    expect(effectiveRole({})).toBeNull();
  });
});

// Spec §2 permission matrix, plus decisions 9 (clients never delete tasks)
// and 10 (agency members do not manage project members).
const MATRIX: Record<string, [(role: EffectiveRole) => boolean, Record<EffectiveRole, boolean>]> = {
  "create/delete project": [
    canCreateProject,
    { owner: true, manager: false, member: false, contributor: false, client: false },
  ],
  "agency settings and agency members": [
    canManageAgency,
    { owner: true, manager: false, member: false, contributor: false, client: false },
  ],
  "project members and clients": [
    canManageProjectMembers,
    { owner: true, manager: true, member: false, contributor: false, client: false },
  ],
  "edit project settings": [
    canEditProject,
    { owner: true, manager: true, member: false, contributor: false, client: false },
  ],
  "add, rename and remove repositories": [
    canManageRepositories,
    { owner: true, manager: true, member: false, contributor: false, client: false },
  ],
  "add, rename, finish and remove features": [
    canManageFeatures,
    { owner: true, manager: true, member: false, contributor: false, client: false },
  ],
  "see agent sessions": [
    seesSessions,
    { owner: true, manager: true, member: true, contributor: true, client: false },
  ],
  "end an agent session": [
    canEndSession,
    { owner: true, manager: true, member: true, contributor: false, client: false },
  ],
  "reopen the agent session of another person": [
    canTakeOverSession,
    { owner: true, manager: true, member: false, contributor: false, client: false },
  ],
  "delete project": [
    canDeleteProject,
    { owner: true, manager: false, member: false, contributor: false, client: false },
  ],
  "agency-wide views": [
    isAgencyStaff,
    { owner: true, manager: false, member: true, contributor: false, client: false },
  ],
  "change task status": [
    canChangeStatus,
    { owner: true, manager: true, member: true, contributor: true, client: false },
  ],
  "drag and drop reorder": [
    canReorder,
    { owner: true, manager: true, member: true, contributor: true, client: false },
  ],
  "delete tasks": [
    canDeleteTask,
    { owner: true, manager: true, member: true, contributor: false, client: false },
  ],
  "view dashboard": [
    canViewDashboard,
    { owner: true, manager: true, member: true, contributor: false, client: false },
  ],
};

describe("permission matrix", () => {
  for (const [action, [predicate, expected]] of Object.entries(MATRIX)) {
    for (const role of ROLES) {
      it(`${action}: ${role} → ${expected[role]}`, () => {
        expect(predicate(role)).toBe(expected[role]);
      });
    }
  }

  it("denies everything to someone with no role", () => {
    for (const [, [predicate]] of Object.entries(MATRIX)) {
      expect(predicate(null as unknown as EffectiveRole)).toBe(false);
    }
  });
});

describe("allowedCreateStatus", () => {
  it("forces clients into the backlog", () => {
    expect(allowedCreateStatus("client", "in_progress")).toBe("backlog");
    expect(allowedCreateStatus("client", undefined)).toBe("backlog");
  });

  it("lets everyone else pick a status, defaulting to backlog", () => {
    for (const role of ROLES.filter((r) => r !== "client")) {
      expect(allowedCreateStatus(role, "todo")).toBe("todo");
      expect(allowedCreateStatus(role, undefined)).toBe("backlog");
    }
  });
});

describe("canCreateInColumn", () => {
  it("offers a client the backlog only, and everyone else every column", () => {
    expect(taskStatuses.filter((status) => canCreateInColumn("client", status))).toEqual(["backlog"]);
    for (const role of ROLES.filter((r) => r !== "client")) {
      expect(taskStatuses.filter((status) => canCreateInColumn(role, status)), role).toEqual([...taskStatuses]);
    }
  });
});

describe("canEditTask", () => {
  const own = { createdBy: "u1", status: "backlog" };

  it("lets staff, managers and contributors edit any task", () => {
    for (const role of ["owner", "manager", "member", "contributor"] as const) {
      expect(canEditTask(role, "someone-else", { createdBy: "u1", status: "done" })).toBe(true);
    }
  });

  it("limits clients to their own backlog tasks", () => {
    expect(canEditTask("client", "u1", own)).toBe(true);
    expect(canEditTask("client", "u2", own)).toBe(false);
    expect(canEditTask("client", "u1", { createdBy: "u1", status: "todo" })).toBe(false);
    expect(canEditTask("client", "u1", { createdBy: null, status: "backlog" })).toBe(false);
  });

  it("denies users without a role", () => {
    expect(canEditTask(null, "u1", own)).toBe(false);
  });

  it("governs attachment deletion the same way", () => {
    expect(canDeleteAttachment("client", "u1", own)).toBe(true);
    expect(canDeleteAttachment("client", "u2", own)).toBe(false);
    expect(canDeleteAttachment("member", "u2", { createdBy: "u1", status: "done" })).toBe(true);
  });
});

describe("filterClientUpdates", () => {
  it("passes through the client-editable fields", () => {
    const updates = Object.fromEntries(CLIENT_EDITABLE_FIELDS.map((f) => [f, "x"]));
    expect(filterClientUpdates(updates)).toEqual(updates);
    expect(CLIENT_EDITABLE_FIELDS).toEqual([
      "title",
      "description",
      "repositoryId",
      "featureId",
      "priority",
      "assignedTo",
      "reviewerId",
      "team",
      "dueDate",
    ]);
  });

  it("rejects the whole update when a forbidden field is present", () => {
    expect(filterClientUpdates({ title: "x", status: "done" })).toBeNull();
    expect(filterClientUpdates({ position: 5 })).toBeNull();
  });
});

describe("canManageApiKeys", () => {
  it("always allows agency staff, managers and contributors", () => {
    for (const role of ["owner", "manager", "member", "contributor"] as const) {
      expect(canManageApiKeys(role, false)).toBe(true);
    }
  });

  it("allows clients only when the agency permits client keys", () => {
    expect(canManageApiKeys("client", true)).toBe(true);
    expect(canManageApiKeys("client", false)).toBe(false);
    expect(canManageApiKeys(null, true)).toBe(false);
  });
});

describe("deny by default", () => {
  // Legacy callers passed `{ userId, role }`; an unknown role must never grant access.
  const bogus = [undefined, "admin", "", { role: "owner" }, 1] as unknown as EffectiveRole[];

  it("treats any unknown role value as no role", () => {
    for (const role of bogus) {
      expect(canEditTask(role, "u1", { createdBy: "u1", status: "backlog" }), String(role)).toBe(false);
      expect(canDeleteTask(role), String(role)).toBe(false);
      expect(canManageApiKeys(role, true), String(role)).toBe(false);
      expect(allowedCreateStatus(role, "done"), String(role)).toBe("backlog");
    }
  });
});

describe("agencyWideRole", () => {
  it("is the agency role for staff, whatever their project roles", () => {
    expect(agencyWideRole({ agencyRole: "owner", projectRoles: {} })).toBe("owner");
    expect(agencyWideRole({ agencyRole: "member", projectRoles: { p1: "client" } })).toBe("member");
  });

  it("is the strongest project role for project-only people", () => {
    expect(agencyWideRole({ agencyRole: null, projectRoles: { p1: "client", p2: "contributor" } })).toBe("contributor");
    expect(agencyWideRole({ agencyRole: null, projectRoles: { p1: "manager", p2: "client" } })).toBe("manager");
    expect(agencyWideRole({ agencyRole: null, projectRoles: { p1: "client" } })).toBe("client");
  });

  it("is null without any membership", () => {
    expect(agencyWideRole({ agencyRole: null, projectRoles: {} })).toBeNull();
  });
});
