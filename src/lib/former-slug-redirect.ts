import { redirect } from "next/navigation";
import { projectPageUrl, type PageSearchParams } from "@/lib/api-paths";

/**
 * Sends a visitor who came by a slug that the project had before to the same page under the current slug.
 * The redirect is temporary on purpose: a project can take its former slug back, and a browser that had
 * cached a permanent redirect would then bounce between the two addresses.
 */
export function redirectFromFormerSlug(
  requested: { agencySlug: string; projectSlug: string },
  currentSlug: string,
  below: readonly string[] = [],
  searchParams: PageSearchParams = {},
): void {
  if (requested.projectSlug === currentSlug) return;
  redirect(projectPageUrl({ agencySlug: requested.agencySlug, projectSlug: currentSlug }, below, searchParams));
}
