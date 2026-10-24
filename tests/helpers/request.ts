/** Builds a `Request` for a route handler: JSON body, optional session cookie. */
export function jsonRequest(
  path: string,
  options: { method?: string; body?: unknown; cookie?: string } = {},
): Request {
  const headers = new Headers();
  if (options.cookie) headers.set("cookie", options.cookie);
  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
    body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
  }
  return new Request(`http://localhost${path}`, { method: options.method ?? "GET", headers, body });
}
