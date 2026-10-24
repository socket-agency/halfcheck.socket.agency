import { z } from "zod";

export const uuidSchema = z.string().uuid();

export const emailSchema = z.string().trim().toLowerCase().email().max(500);

/** Display names for agencies and projects. */
export const nameSchema = z.string().trim().min(1).max(100);

/** A person's display name. */
export const userNameSchema = z.string().trim().min(1).max(200);

export const passwordSchema = z.string().min(8).max(200);

function isCalendarDate(value: string): boolean {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** `YYYY-MM-DD` that exists on the calendar. */
export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD")
  .refine(isCalendarDate, "Must be a real calendar date");

/**
 * A list that may arrive as `a,b,c` (query string), `["a","b"]` (JSON) or
 * be absent. Entries are trimmed and deduplicated; an empty value is absent.
 */
export function csvList<T extends z.ZodTypeAny>(item: T) {
  return z.preprocess((value) => {
    if (value === undefined || value === null || value === "") return undefined;
    const raw = Array.isArray(value) ? value : String(value).split(",");
    const items = raw.map((v) => String(v).trim()).filter(Boolean);
    return items.length > 0 ? [...new Set(items)] : undefined;
  }, z.array(item).optional());
}

/** `1`/`true` (query string) or a boolean; anything else is false. */
export const flagSchema = z.preprocess(
  (value) => value === true || value === "1" || value === "true",
  z.boolean(),
);

/** Optional free text where blank input means "not given". */
export function optionalText(max: number) {
  return z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(1).max(max).optional(),
  );
}
