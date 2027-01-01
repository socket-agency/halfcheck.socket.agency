export const TASKS_CHANGED_EVENT = "halfcheck:tasks-changed";

const WRITING_TOOLS: ReadonlySet<string> = new Set(["createTask", "updateTask", "deleteTask"]);

type Part = { type: string; state?: string; toolName?: string };
type Message = { role: string; parts: readonly Part[] };

const toolOf = (part: Part) => (part.type === "dynamic-tool" ? part.toolName : part.type.startsWith("tool-") ? part.type.slice("tool-".length) : undefined);

export function turnChangedTasks(messages: readonly Message[]): boolean {
  const newest = messages.at(-1);
  if (!newest || newest.role !== "assistant") return false;
  return newest.parts.some((part) => {
    const tool = toolOf(part);
    return tool !== undefined && WRITING_TOOLS.has(tool) && part.state === "output-available";
  });
}
