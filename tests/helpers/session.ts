import type { User } from "@/db/schema";
import { SESSION_COOKIE, signSessionToken } from "@/lib/auth";

/** A `cookie` header value that authenticates `user` against route handlers. */
export async function cookieFor(user: Pick<User, "id" | "tokenVersion">): Promise<string> {
  return `${SESSION_COOKIE}=${await signSessionToken(user)}`;
}
