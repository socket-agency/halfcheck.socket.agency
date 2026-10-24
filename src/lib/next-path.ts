/**
 * The path to send someone to after they sign in. Only a same-origin,
 * absolute path is honored (`/acme?x=1`), never a scheme, a protocol-relative
 * `//host`, a backslash trick, or the login page itself; everything else
 * lands on the root router.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/")) return "/";
  if (raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  if (raw === "/login" || raw.startsWith("/login?")) return "/";
  return raw;
}
