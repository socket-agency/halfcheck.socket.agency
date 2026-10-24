import { z } from "zod";
import { RESERVED_AGENCY_SLUGS, RESERVED_PROJECT_SLUGS, SLUG_PATTERN } from "@/lib/slugs";

export { RESERVED_AGENCY_SLUGS, RESERVED_PROJECT_SLUGS, SLUG_PATTERN, slugify } from "@/lib/slugs";

const slugSchema = (reserved: readonly string[], kind: string) =>
  z
    .string()
    .regex(SLUG_PATTERN, "Use lowercase letters, numbers and hyphens (1 to 40 characters)")
    .refine((slug) => !reserved.includes(slug), (slug) => ({
      message: `"${slug}" is a reserved ${kind} slug`,
    }));

export const agencySlugSchema = slugSchema(RESERVED_AGENCY_SLUGS, "agency");
export const projectSlugSchema = slugSchema(RESERVED_PROJECT_SLUGS, "project");
