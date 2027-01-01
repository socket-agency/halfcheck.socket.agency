import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import type { DataError, DataErrorCode } from "@/lib/data/errors";

/** `{ error, details? }` JSON body with the given status; the shape every route returns on failure. */
export function jsonError(status: number, error: string, details?: unknown): NextResponse {
  return NextResponse.json(details === undefined ? { error } : { error, details }, { status });
}

export function refusedBodyResponse(error: ZodError): NextResponse {
  const [issue] = error.issues;
  const field = issue?.path[0];
  return jsonError(400, issue?.message ?? "Invalid data", { ...error.flatten(), ...(typeof field === "string" ? { field } : {}) });
}

/** Parses a JSON request body, or yields the 400 response to return as-is. */
export async function parseJson(
  request: Request,
): Promise<{ data: unknown; error?: never } | { data?: never; error: NextResponse }> {
  try {
    return { data: await request.json() };
  } catch {
    return { error: jsonError(400, "Invalid JSON") };
  }
}

function pgErrorDetail(err: unknown, key: "code" | "constraint"): string | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const { [key]: own, cause } = err as { code?: unknown; constraint?: unknown; cause?: { code?: unknown; constraint?: unknown } };
  const found = own ?? cause?.[key];
  return typeof found === "string" ? found : undefined;
}

/** Postgres SQLSTATE of a failed query, unwrapping drizzle's query error. */
export const pgErrorCode = (err: unknown) => pgErrorDetail(err, "code");

export const pgErrorConstraint = (err: unknown) => pgErrorDetail(err, "constraint");

export function isUniqueViolation(err: unknown): boolean {
  return pgErrorCode(err) === "23505";
}

const DATA_ERROR_STATUS: Record<DataErrorCode, number> = {
  not_found: 404,
  conflict: 409,
  forbidden: 403,
  invalid: 400,
};

/** The HTTP answer for a business-rule failure raised by the data layer. */
export function dataErrorResponse(err: DataError): NextResponse {
  return jsonError(DATA_ERROR_STATUS[err.code], err.message, err.field === undefined ? undefined : { field: err.field });
}
