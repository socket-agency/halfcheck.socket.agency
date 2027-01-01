/** Slug rules shared by validation, URL building and the UI. */

export const SLUG_MAX_LENGTH = 40;

/** Lowercase letters, digits and inner hyphens; 1 to 40 characters. */
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** Static route segments under `/` that an agency slug would shadow. */
export const RESERVED_AGENCY_SLUGS = [
  "login",
  "register",
  "invite",
  "agencies",
  "my-tasks",
  "account",
  "tasks",
  "api",
  "auth",
  "chat",
  "mcp",
  "conversations",
  "users",
  "cron",
  "saved-views",
  "_next",
  "favicon.ico",
] as const;

/** Static route segments under `/<agency>/` that a project slug would shadow. */
export const RESERVED_PROJECT_SLUGS = [
  "settings",
  "members",
  "api-keys",
  "all-tasks",
  "events",
  "tasks",
  "dashboard",
  "new",
  "projects",
  "conversations",
  "workspace",
] as const;

/** The item that has the slug now, or else the item that had it before. */
export function findBySlug<T extends { slug: string; formerSlugs: readonly string[] }>(
  items: readonly T[],
  slug: string,
): T | undefined {
  return items.find((item) => item.slug === slug) ?? items.find((item) => item.formerSlugs.includes(slug));
}

/** Derives a slug candidate from free text; may be empty if nothing usable remains. */
export function slugify(input: string): string {
  const base = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base.slice(0, SLUG_MAX_LENGTH).replace(/-+$/g, "");
}
