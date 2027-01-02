import { describe, expect, it } from "vitest";
import * as taskFilters from "@/lib/task-filters";
import {
  EMPTY_FILTERS,
  applyTaskFilters,
  compareTasks,
  hasActiveFilters,
  parseTaskFilters,
  serializeTaskFilters,
  type FilterableTask,
  type TaskFilters,
} from "@/lib/task-filters";

const U1 = "10000000-0000-4000-a000-000000000001";
const U2 = "10000000-0000-4000-a000-000000000002";
const P1 = "20000000-0000-4000-a000-000000000001";
const P2 = "20000000-0000-4000-a000-000000000002";

const R1 = "30000000-0000-4000-a000-000000000001";
const R2 = "30000000-0000-4000-a000-000000000002";

const F1 = "40000000-0000-4000-a000-000000000001";
const F2 = "40000000-0000-4000-a000-000000000002";

type TestTask = FilterableTask & { id: string };

const task = (overrides: Partial<TestTask> & { id: string }): TestTask => ({
  projectId: P1,
  title: "Task",
  description: null,
  status: "todo",
  priority: "medium",
  team: "agency",
  assignedTo: null,
  repositoryId: null,
  featureId: null,
  position: 1000,
  dueDate: null,
  reviewsPassed: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("parseTaskFilters", () => {
  it("reads URLSearchParams with field names as keys and comma lists", () => {
    const filters = parseTaskFilters(
      new URLSearchParams(`status=todo,done&assignedTo=${U1},none&overdue=1&search=hero&sort=dueDate&order=desc`),
    );
    expect(filters).toEqual({
      ...EMPTY_FILTERS,
      status: ["todo", "done"],
      assignedTo: [U1, "none"],
      overdue: true,
      search: "hero",
      sort: "dueDate",
      order: "desc",
    });
  });

  it("reads the record shape Next.js hands to pages", () => {
    const filters = parseTaskFilters({ priority: ["high", "urgent"], team: "client", ignored: "x" });
    expect(filters.priority).toEqual(["high", "urgent"]);
    expect(filters.team).toEqual(["client"]);
  });

  it("drops invalid values field by field instead of failing", () => {
    const filters = parseTaskFilters(new URLSearchParams("status=todo,bogus&priority=high&sort=hack"));
    expect(filters.status).toBeUndefined();
    expect(filters.priority).toEqual(["high"]);
    expect(filters.sort).toBe("position");
  });

  it("returns the defaults for empty input", () => {
    expect(parseTaskFilters(new URLSearchParams())).toEqual(EMPTY_FILTERS);
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
  });
});

describe("serializeTaskFilters", () => {
  it("writes only non-default fields and round-trips through parse", () => {
    const filters: TaskFilters = {
      ...EMPTY_FILTERS,
      status: ["todo", "in_progress"],
      assignedTo: ["none"],
      overdue: true,
      search: "api",
      sort: "priority",
      order: "desc",
    };
    const params = serializeTaskFilters(filters);
    expect(params.toString()).toBe(
      "status=todo%2Cin_progress&assignedTo=none&overdue=1&search=api&sort=priority&order=desc",
    );
    expect(parseTaskFilters(params)).toEqual(filters);
    expect(hasActiveFilters(filters)).toBe(true);
  });

  it("carries the owed reviews through the address and counts them as a filter", () => {
    const filters: TaskFilters = { ...EMPTY_FILTERS, reviewOwed: ["opus", "fable"] };
    const params = serializeTaskFilters(filters);
    expect(params.toString()).toBe("reviewOwed=opus%2Cfable");
    expect(parseTaskFilters(params)).toEqual(filters);
    expect(hasActiveFilters(filters)).toBe(true);
  });

  it("carries repositories and the tasks without a repository through the address", () => {
    const filters = parseTaskFilters(new URLSearchParams(`repositoryId=${R1},none`));
    expect(filters).toEqual({ ...EMPTY_FILTERS, repositoryId: [R1, taskFilters.NO_REPOSITORY] });
    expect(parseTaskFilters(serializeTaskFilters(filters))).toEqual(filters);
    expect(hasActiveFilters(filters)).toBe(true);
    expect(parseTaskFilters(new URLSearchParams("repositoryId=api&status=todo"))).toEqual({ ...EMPTY_FILTERS, status: ["todo"] });
  });

  it("carries features and the tasks without a feature through the address", () => {
    const filters = parseTaskFilters(new URLSearchParams(`featureId=${F1},none`));
    expect(filters).toEqual({ ...EMPTY_FILTERS, featureId: [F1, taskFilters.NO_FEATURE] });
    expect(parseTaskFilters(serializeTaskFilters(filters))).toEqual(filters);
    expect(hasActiveFilters(filters)).toBe(true);
    expect(parseTaskFilters(new URLSearchParams("featureId=login&status=todo"))).toEqual({ ...EMPTY_FILTERS, status: ["todo"] });
  });

  it("carries sessions and the tasks without a session through the address", () => {
    const filters = parseTaskFilters(new URLSearchParams(`sessionId=${F1},none`));
    expect(filters).toEqual({ ...EMPTY_FILTERS, sessionId: [F1, taskFilters.NO_SESSION] });
    expect(parseTaskFilters(serializeTaskFilters(filters))).toEqual(filters);
    expect(hasActiveFilters(filters)).toBe(true);
    expect(parseTaskFilters(new URLSearchParams("sessionId=login&status=todo"))).toEqual({ ...EMPTY_FILTERS, status: ["todo"] });
  });

  it("serializes the defaults to an empty query", () => {
    expect(serializeTaskFilters(EMPTY_FILTERS).toString()).toBe("");
    expect(serializeTaskFilters({ ...EMPTY_FILTERS, status: [] }).toString()).toBe("");
  });

  it("treats sort and order as presentation, not an active filter", () => {
    expect(hasActiveFilters({ ...EMPTY_FILTERS, sort: "dueDate", order: "desc" })).toBe(false);
  });
});

describe("applyTaskFilters", () => {
  const tasks = [
    task({ id: "a", status: "todo", priority: "high", team: "agency", assignedTo: U1, dueDate: "2026-01-10" }),
    task({ id: "b", status: "done", priority: "low", team: "client", assignedTo: U2, dueDate: "2026-01-01" }),
    task({ id: "c", status: "in_progress", priority: "urgent", assignedTo: null, dueDate: "2026-01-01", projectId: P2, title: "Fix API", description: "REST endpoints" }),
  ];

  it("returns everything for the empty filter set", () => {
    expect(applyTaskFilters(tasks, EMPTY_FILTERS)).toEqual(tasks);
  });

  it("filters by every list field, with none meaning unassigned", () => {
    const ids = (filters: Partial<typeof EMPTY_FILTERS>) =>
      applyTaskFilters(tasks, { ...EMPTY_FILTERS, ...filters }).map((t) => t.id);
    expect(ids({ status: ["todo", "done"] })).toEqual(["a", "b"]);
    expect(ids({ priority: ["urgent"] })).toEqual(["c"]);
    expect(ids({ team: ["client"] })).toEqual(["b"]);
    expect(ids({ assignedTo: [U2] })).toEqual(["b"]);
    expect(ids({ assignedTo: ["none"] })).toEqual(["c"]);
    expect(ids({ assignedTo: [U1, "none"] })).toEqual(["a", "c"]);
    expect(ids({ projectId: [P2] })).toEqual(["c"]);
    expect(ids({ status: ["todo"], priority: ["low"] })).toEqual([]);
  });

  it("keeps only tasks in review that still owe one of the named reviews", () => {
    const reviewed = [
      task({ id: "owes-fable", status: "in_review", reviewsPassed: ["human", "opus"] }),
      task({ id: "owes-all", status: "in_review" }),
      task({ id: "passed-all", status: "in_review", reviewsPassed: ["human", "opus", "fable"] }),
      task({ id: "not-in-review", status: "in_progress" }),
      task({ id: "moved-on", status: "to_deploy", reviewsPassed: ["human"] }),
    ];
    const ids = (reviewOwed: TaskFilters["reviewOwed"]) =>
      applyTaskFilters(reviewed, { ...EMPTY_FILTERS, reviewOwed }).map((t) => t.id);
    expect(ids(["fable"])).toEqual(["owes-fable", "owes-all"]);
    expect(ids(["opus"])).toEqual(["owes-all"]);
    expect(ids(["human", "fable"])).toEqual(["owes-fable", "owes-all"]);
  });

  it("filters by repository, with none meaning a task without a repository", () => {
    const inRepositories = [
      task({ id: "api", repositoryId: R1 }),
      task({ id: "ios", repositoryId: R2 }),
      task({ id: "general" }),
    ];
    const ids = (repositoryId: TaskFilters["repositoryId"]) =>
      applyTaskFilters(inRepositories, { ...EMPTY_FILTERS, repositoryId }).map((t) => t.id);
    expect(ids([R1])).toEqual(["api"]);
    expect(ids(["none"])).toEqual(["general"]);
    expect(ids([R2, "none"])).toEqual(["ios", "general"]);
  });

  it("filters by feature, with none meaning a task without a feature", () => {
    const inFeatures = [
      task({ id: "login", featureId: F1 }),
      task({ id: "search", featureId: F2 }),
      task({ id: "loose" }),
    ];
    const ids = (featureId: TaskFilters["featureId"]) =>
      applyTaskFilters(inFeatures, { ...EMPTY_FILTERS, featureId }).map((t) => t.id);
    expect(ids([F1])).toEqual(["login"]);
    expect(ids(["none"])).toEqual(["loose"]);
    expect(ids([F2, "none"])).toEqual(["search", "loose"]);
  });

  it("filters by session, with none meaning a task without a session", () => {
    const inSessions = [task({ id: "login", sessionId: F1 }), task({ id: "search", sessionId: F2 }), task({ id: "loose" })];
    const ids = (sessionId: TaskFilters["sessionId"]) =>
      applyTaskFilters(inSessions, { ...EMPTY_FILTERS, sessionId }).map((t) => t.id);
    expect(ids([F1])).toEqual(["login"]);
    expect(ids(["none"])).toEqual(["loose"]);
    expect(ids([F2, "none"])).toEqual(["search", "loose"]);
  });

  it("treats overdue as due before today and not done", () => {
    const ids = applyTaskFilters(tasks, { ...EMPTY_FILTERS, overdue: true }, "2026-01-05").map((t) => t.id);
    expect(ids).toEqual(["c"]);
  });

  it("searches title and description case-insensitively", () => {
    expect(applyTaskFilters(tasks, { ...EMPTY_FILTERS, search: "rest" }).map((t) => t.id)).toEqual(["c"]);
    expect(applyTaskFilters(tasks, { ...EMPTY_FILTERS, search: "FIX" }).map((t) => t.id)).toEqual(["c"]);
    expect(applyTaskFilters(tasks, { ...EMPTY_FILTERS, search: "nothing" })).toEqual([]);
  });
});

describe("compareTasks and who created a task", () => {
  const sameHigh = [
    task({ id: "agent", priority: "high", createdVia: "agent", position: 1000 }),
    task({ id: "unknown", priority: "high", createdVia: null, position: 2000 }),
    task({ id: "person", priority: "high", createdVia: "person", position: 3000 }),
    task({ id: "urgent-agent", priority: "urgent", createdVia: "agent", position: 4000 }),
  ];

  it("puts a person's task before an agent's task of the same priority, in both directions", () => {
    const ids = (dir: "asc" | "desc") => [...sameHigh].sort(compareTasks("priority", dir)).map((t) => t.id);
    expect(ids("desc")).toEqual(["urgent-agent", "person", "unknown", "agent"]);
    expect(ids("asc")).toEqual(["person", "unknown", "agent", "urgent-agent"]);
  });

  it("leaves the other orders to the dragged position", () => {
    expect([...sameHigh].sort(compareTasks("position", "asc")).map((t) => t.id)).toEqual(["agent", "unknown", "person", "urgent-agent"]);
  });
});

describe("compareTasks", () => {
  const tasks = [
    task({ id: "a", priority: "low", dueDate: null, position: 3000, title: "b" }),
    task({ id: "b", priority: "urgent", dueDate: "2026-02-01", position: 1000, title: "a" }),
    task({ id: "c", priority: "high", dueDate: "2026-01-01", position: 2000, title: "C" }),
  ];
  const order = (sort: Parameters<typeof compareTasks>[0], dir: "asc" | "desc") =>
    [...tasks].sort(compareTasks(sort, dir)).map((t) => t.id);

  it("sorts by position, priority weight, due date with nulls last, and title", () => {
    expect(order("position", "asc")).toEqual(["b", "c", "a"]);
    expect(order("priority", "desc")).toEqual(["b", "c", "a"]);
    expect(order("priority", "asc")).toEqual(["a", "c", "b"]);
    expect(order("dueDate", "asc")).toEqual(["c", "b", "a"]);
    expect(order("dueDate", "desc")).toEqual(["b", "c", "a"]);
    expect(order("title", "asc")).toEqual(["b", "a", "c"]);
  });
});

describe("compareTasks on tasks at the same position", () => {
  const older = task({ id: "z", createdAt: "2026-01-01T00:00:00.000Z" });
  const newerFirstId = task({ id: "a", createdAt: new Date("2026-01-02T00:00:00.000Z") });
  const newerSecondId = task({ id: "b", createdAt: "2026-01-02T00:00:00.000Z" });
  const settled = ["z", "a", "b"];

  it.each(["position", "priority", "title", "dueDate"] as const)("orders them as the server does, by age and then by id, when sorted by %s", (sort) => {
    for (const dir of ["asc", "desc"] as const) {
      const ids = (tasks: TestTask[]) => tasks.sort(compareTasks(sort, dir)).map((t) => t.id);
      expect(ids([newerSecondId, newerFirstId, older])).toEqual(settled);
      expect(ids([newerFirstId, older, newerSecondId])).toEqual(settled);
    }
  });
});

describe("toggleFilterValue", () => {
  it("adds a value to an empty list field and removes it again", () => {
    const added = taskFilters.toggleFilterValue(EMPTY_FILTERS, "priority", "high");
    expect(added.priority).toEqual(["high"]);
    const removed = taskFilters.toggleFilterValue(added, "priority", "high");
    expect(removed.priority).toBeUndefined();
  });

  it("keeps other values and does not mutate the input", () => {
    const base: TaskFilters = { ...EMPTY_FILTERS, priority: ["low", "high"] };
    const result = taskFilters.toggleFilterValue(base, "priority", "low");
    expect(result.priority).toEqual(["high"]);
    expect(base.priority).toEqual(["low", "high"]);
  });
});
