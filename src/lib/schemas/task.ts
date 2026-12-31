import { z } from "zod";
import { reviewKinds, taskPriorities, taskStatuses, taskTeams } from "@/db/schema";
import { csvList, dateOnlySchema, flagSchema, optionalText, uuidSchema } from "./common";

export const taskTitleSchema = z.string().trim().min(1).max(500);
export const taskDescriptionSchema = z.string().max(10_000).nullish();
export const DEPLOY_NOTE_MAX_LENGTH = 200;
const deployNoteSchema = z
  .string()
  .trim()
  .max(DEPLOY_NOTE_MAX_LENGTH)
  .regex(/^[^\r\n]*$/, "Must be one line")
  .nullish()
  .describe("Why a task in the \"To Deploy\" column is not live yet, in one line; only accepted in that column");

const reviewsSchema = z
  .strictObject(Object.fromEntries(reviewKinds.map((kind) => [kind, z.boolean().optional()])) as Record<
    (typeof reviewKinds)[number],
    z.ZodOptional<z.ZodBoolean>
  >)
  .optional()
  .describe(
    'Which reviews a task in the "In Review" column has passed (true) or still owes (false); name only the reviews that change; only accepted in that column. A person in the app sets "human"; an AI reviewer sets "opus" and "fable" through MCP',
  );

export const agentReviewsSchema = z
  .strictObject({ opus: z.boolean().optional(), fable: z.boolean().optional() })
  .optional()
  .describe(
    'For an AI reviewer: set "opus" or "fable" to true when that model\'s review of a task in the "In Review" column has passed, or to false to reopen it; name only your own review. The human review is marked by a person in the app',
  );
export type ReviewsInput = NonNullable<z.infer<typeof reviewsSchema>>;

/** Fields a task accepts from any caller (REST, AI tools, MCP). Position is server-owned. */
export const createTaskSchema = z.object({
  title: taskTitleSchema,
  description: taskDescriptionSchema,
  status: z.enum(taskStatuses).default("backlog"),
  priority: z.enum(taskPriorities).default("medium"),
  assignedTo: uuidSchema.nullish(),
  reviewerId: uuidSchema.nullish(),
  /** Derived from the assignee's membership when omitted. */
  team: z.enum(taskTeams).optional(),
  dueDate: dateOnlySchema.nullish(),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z.object({
  title: taskTitleSchema.optional(),
  description: taskDescriptionSchema,
  status: z.enum(taskStatuses).optional(),
  priority: z.enum(taskPriorities).optional(),
  assignedTo: uuidSchema.nullish(),
  reviewerId: uuidSchema.nullish(),
  team: z.enum(taskTeams).optional(),
  dueDate: dateOnlySchema.nullish(),
  deployNote: deployNoteSchema,
  reviews: reviewsSchema,
});
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

/** Where a task lands: the column and the task it should follow (null = top). */
export const moveTaskSchema = z.object({
  status: z.enum(taskStatuses),
  afterId: uuidSchema.nullable(),
  deployNote: deployNoteSchema,
  reviews: reviewsSchema,
});
export type MoveTaskInput = z.infer<typeof moveTaskSchema>;

export const taskSortFields = [
  "position",
  "title",
  "priority",
  "dueDate",
  "createdAt",
  "updatedAt",
] as const;
export type TaskSortField = (typeof taskSortFields)[number];

/** Sentinel for "no assignee" in the `assignedTo` filter. */
export const UNASSIGNED = "none";

/** Query-string friendly filters shared by the board, All Tasks and the AI tools. */
export const taskFiltersSchema = z.object({
  status: csvList(z.enum(taskStatuses)),
  priority: csvList(z.enum(taskPriorities)),
  team: csvList(z.enum(taskTeams)),
  assignedTo: csvList(z.union([uuidSchema, z.literal(UNASSIGNED)])),
  projectId: csvList(uuidSchema),
  reviewOwed: csvList(z.enum(reviewKinds)),
  overdue: flagSchema,
  search: optionalText(200),
  sort: z.enum(taskSortFields).default("position"),
  order: z.enum(["asc", "desc"]).default("asc"),
});
export type TaskFilters = z.infer<typeof taskFiltersSchema>;
