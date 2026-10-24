/** A failed `apiFetch`. `status` is 0 when the request never reached the server. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type ApiInit = Omit<RequestInit, "body"> & {
  /** Serialized as the JSON body; the method defaults to POST when given. */
  json?: unknown;
  body?: BodyInit | null;
};

async function readError(response: Response): Promise<string> {
  try {
    const data: unknown = await response.json();
    if (data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string") {
      return (data as { error: string }).error;
    }
  } catch {
    // not JSON
  }
  return response.statusText || `Request failed with status ${response.status}`;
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

  if (!response.ok) throw new ApiError(response.status, await readError(response));
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
