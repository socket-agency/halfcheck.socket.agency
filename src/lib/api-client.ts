/** A failed `apiFetch`. `status` is 0 when the request never reached the server. */
export class ApiError extends Error {
  readonly status: number;
  readonly field: string | null;

  constructor(status: number, message: string, field: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.field = field;
  }
}

export const SESSION_ENDED = "Your session ended. Sign in again, then come back to this tab.";

const ENDED_ACCESS: Record<number, string> = {
  401: SESSION_ENDED,
  403: "You no longer have access to this.",
  404: "This is no longer here.",
};

export function endedAccess(failure: unknown): string | null {
  return failure instanceof ApiError ? (ENDED_ACCESS[failure.status] ?? null) : null;
}

type ApiInit = Omit<RequestInit, "body"> & {
  /** Serialized as the JSON body; the method defaults to POST when given. */
  json?: unknown;
  body?: BodyInit | null;
};

function refusedField(details: unknown): string | null {
  const field = typeof details === "object" && details !== null ? (details as { field?: unknown }).field : undefined;
  return typeof field === "string" ? field : null;
}

async function readError(response: Response): Promise<ApiError> {
  try {
    const data: unknown = await response.json();
    if (data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string") {
      const { error, details } = data as { error: string; details?: unknown };
      return new ApiError(response.status, error, refusedField(details));
    }
  } catch {
    // not JSON
  }
  return new ApiError(response.status, response.statusText || `Request failed with status ${response.status}`);
}

/**
 * `fetch` for the app's own JSON API: sends cookies, serializes `json`,
 * and turns every non-2xx response into an `ApiError` so callers only
 * handle one failure shape.
 */
export async function apiFetch<T = unknown>(url: string, init: ApiInit = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const request: RequestInit = { credentials: "same-origin", ...rest };
  const mergedHeaders = new Headers(headers);
  if (json !== undefined) {
    request.method = rest.method ?? "POST";
    request.body = JSON.stringify(json);
    mergedHeaders.set("Content-Type", "application/json");
  }
  request.headers = mergedHeaders;

  let response: Response;
  try {
    response = await fetch(url, request);
  } catch {
    throw new ApiError(0, "Could not reach the server");
  }

  if (!response.ok) throw await readError(response);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
