import { z } from "zod";
import { NO_FEATURE_LABEL } from "@/lib/feature-view";

const featureNameSchema = z
  .string()
  .trim()
  .min(1, "Give the feature a name")
  .max(60, "A feature name has at most 60 characters")
  .refine(
    (name) => name.toLowerCase() !== NO_FEATURE_LABEL.toLowerCase(),
    `${NO_FEATURE_LABEL} is the entry for tasks without a feature; choose another name`,
  );

export const createFeatureSchema = z.object({ name: featureNameSchema });
export type CreateFeatureInput = z.infer<typeof createFeatureSchema>;

export const updateFeatureSchema = createFeatureSchema.partial().extend({ finished: z.boolean().optional() });
export type UpdateFeatureInput = z.infer<typeof updateFeatureSchema>;
