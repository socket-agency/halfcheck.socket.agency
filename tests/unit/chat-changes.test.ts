import { describe, expect, it } from "vitest";
import { turnChangedTasks } from "@/lib/chat-changes";

const user = { role: "user", parts: [{ type: "text", text: "Add a task" }] };
const assistant = (...parts: { type: string; [key: string]: unknown }[]) => ({ role: "assistant", parts });
const done = (tool: string) => ({ type: `tool-${tool}`, state: "output-available", output: {} });

describe("whether a chat turn changed tasks", () => {
  it("is true when the assistant created, updated or deleted a task", () => {
    for (const tool of ["createTask", "updateTask", "deleteTask"]) {
      expect(turnChangedTasks([user, assistant(done(tool), { type: "text", text: "Done" })])).toBe(true);
    }
  });

  it("is false when the assistant only read", () => {
    expect(turnChangedTasks([user, assistant(done("listTasks"), done("getBoardSummary"), { type: "text", text: "3 tasks" })])).toBe(false);
  });

  it("is false when the write did not run to its end", () => {
    expect(turnChangedTasks([user, assistant({ type: "tool-createTask", state: "output-error", errorText: "no" })])).toBe(false);
    expect(turnChangedTasks([user, assistant({ type: "tool-createTask", state: "input-available", input: {} })])).toBe(false);
  });

  it("looks only at the newest turn", () => {
    expect(turnChangedTasks([user, assistant(done("createTask")), user, assistant({ type: "text", text: "Hello" })])).toBe(false);
  });

  it("is false for an empty chat", () => {
    expect(turnChangedTasks([])).toBe(false);
  });
});
