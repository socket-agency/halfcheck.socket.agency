import { NextResponse } from "next/server";

/** `{ error, details? }` JSON body with the given status; the shape every route returns on failure. */
export function jsonError(status: number, error: string, details?: unknown): NextResponse {
  return NextResponse.json(details === undefined ? { error } : { error, details }, { status });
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

/** Postgres SQLSTATE of a failed query, unwrapping drizzle's query error. */
export function pgErrorCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const { code, cause } = err as { code?: unknown; cause?: { code?: unknown } };
  const found = code ?? cause?.code;
  return typeof found === "string" ? found : undefined;
}

export function isUniqueViolation(err: unknown): boolean {
  return pgErrorCode(err) === "23505";
}
