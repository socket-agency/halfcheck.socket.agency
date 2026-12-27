const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

function first(value: string | null): string | undefined {
  return value?.split(",")[0]?.trim() || undefined;
}

/**
 * The origin that the visitor used to reach the app, resolved on the server so
 * that markup containing absolute URLs is identical before and after hydration.
 */
export function requestOrigin(headers: Headers, configuredUrl?: string): string {
  if (configuredUrl) return configuredUrl.replace(/\/+$/, "");
  const host = first(headers.get("x-forwarded-host")) ?? first(headers.get("host"));
  if (!host) return "";
  const protocol = first(headers.get("x-forwarded-proto")) ?? (LOCAL_HOST.test(host) ? "http" : "https");
  return `${protocol}://${host}`;
}

/** The host part of `requestOrigin`, for showing an address the way that a visitor types it. */
export function requestHost(headers: Headers, configuredUrl?: string): string {
  return requestOrigin(headers, configuredUrl).replace(/^https?:\/\//, "");
}
