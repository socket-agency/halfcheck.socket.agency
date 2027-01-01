const BASE = "http://local.invalid";
const CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/;

/**
 * The path to send someone to after they sign in. The value is parsed the way
 * a browser would and must stay on this origin: no scheme, no `//host`, no
 * backslash or control-character tricks, and never the login page itself.
 * Anything else lands on the root router.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || CONTROL_OR_BACKSLASH.test(raw)) return "/";
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return "/";
  }
  if (url.origin !== BASE) return "/";
  const path = url.pathname + url.search + url.hash;
  // Dot segments can normalize into a protocol-relative path (`/.//host` -> `//host`).
  if (path.startsWith("//")) return "/";
  if (url.pathname.replace(/\/+$/, "").toLowerCase() === "/login") return "/";
  return path;
}

export function loginHref(from: string): string {
  const next = safeNextPath(from);
  return next === "/" ? "/login" : `/login?${new URLSearchParams({ next })}`;
}
