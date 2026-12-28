import { describe, expect, it } from "vitest";
import * as config from "@/lib/task-config";
import { taskPriorities, taskStatuses, taskTeams } from "@/db/schema";

describe("task-config", () => {
  it("labels and colors every team", () => {
    expect(Object.keys(config.teamLabels).sort()).toEqual([...taskTeams].sort());
    expect(Object.keys(config.teamColors).sort()).toEqual([...taskTeams].sort());
    expect(config.teamLabels.agency).toBe("Agency");
    expect(config.teamLabels.client).toBe("Client");
  });

  it("no longer exposes the old assignee tables", () => {
    expect("assigneeLabels" in config).toBe(false);
    expect("assigneeColors" in config).toBe(false);
  });

  it("covers every status and priority", () => {
    expect(Object.keys(config.statusLabels).sort()).toEqual([...taskStatuses].sort());
    expect(Object.keys(config.statusColors).sort()).toEqual([...taskStatuses].sort());
    expect(Object.keys(config.priorityLabels).sort()).toEqual([...taskPriorities].sort());
    expect(Object.keys(config.priorityColors).sort()).toEqual([...taskPriorities].sort());
  });
});

describe("nextStatus", () => {
  it("names the column that follows each status on the board", () => {
    expect(taskStatuses.map((status) => config.nextStatus(status))).toEqual([...taskStatuses.slice(1), null]);
  });

  it("takes a task in review to the deploy column, from there to done, and a done task nowhere", () => {
    expect(config.nextStatus("in_review")).toBe("to_deploy");
    expect(config.nextStatus("to_deploy")).toBe("done");
    expect(config.nextStatus("done")).toBeNull();
  });
});
