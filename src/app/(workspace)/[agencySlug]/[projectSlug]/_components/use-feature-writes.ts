"use client";

import { apiFetch } from "@/lib/api-client";
import { projectApi } from "@/lib/api-paths";
import { withoutFeature, withStoredFeature, type FeatureEntry } from "@/lib/feature-view";
import type { UpdateFeatureInput } from "@/lib/schemas/feature";
import type { Feature } from "@/lib/types";
import { useWorkspace } from "../../_components/workspace-provider";
import { useProject } from "./project-provider";

export function useFeatureWrites() {
  const { scope, project } = useProject();
  const { changeWorkspace } = useWorkspace();
  const url = `${projectApi(scope)}/features`;

  const urlOf = (featureId: string) => `${url}/${encodeURIComponent(featureId)}`;

  const change = <A>(save: () => Promise<A>, applied: (features: FeatureEntry[], answer: A) => FeatureEntry[]) =>
    changeWorkspace(save, (workspace, answer) => ({
      ...workspace,
      projects: workspace.projects.map((candidate) =>
        candidate.id === project.id ? { ...candidate, features: applied(candidate.features, answer) } : candidate,
      ),
    }));

  const store = async (save: () => Promise<{ feature: Feature }>) =>
    (await change(save, (features, { feature }) => withStoredFeature(features, feature))).feature;

  return {
    add: (name: string) => store(() => apiFetch(url, { json: { name } })),
    update: (featureId: string, changes: UpdateFeatureInput) =>
      store(() => apiFetch(urlOf(featureId), { method: "PATCH", json: changes })),
    remove: (featureId: string) =>
      change(
        () => apiFetch(urlOf(featureId), { method: "DELETE" }),
        (features) => withoutFeature(features, featureId),
      ),
  };
}
