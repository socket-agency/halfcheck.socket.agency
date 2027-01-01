import { describe, expect, it } from "vitest";
import { featureRemovalText, openFeatures, openFirst, withFeatureColors } from "@/lib/feature-view";

const stored = (id: string, name: string, finishedAt: Date | null = null) => ({
  id,
  projectId: "6a1d3a5f-4e1c-4b64-8a6b-1a4a6a1d3a5f",
  name,
  position: 1,
  finishedAt,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

describe("withFeatureColors", () => {
  it("passes on only the id, the name, a color and whether the feature is finished", () => {
    expect(withFeatureColors([stored("a", "Checkout"), stored("b", "Onboarding", new Date(0))])).toEqual([
      { id: "a", name: "Checkout", color: expect.stringMatching(/^#/), finished: false },
      { id: "b", name: "Onboarding", color: expect.stringMatching(/^#/), finished: true },
    ]);
  });

  it("keeps the color of a feature when another feature is finished", () => {
    const colorsOf = (finishedAt: Date | null) =>
      withFeatureColors([stored("a", "Checkout", finishedAt), stored("b", "Onboarding")]).map(({ color }) => color);
    expect(colorsOf(new Date(0))).toEqual(colorsOf(null));
  });
});

describe("openFeatures and openFirst", () => {
  const features = withFeatureColors([stored("a", "Checkout", new Date(0)), stored("b", "Onboarding"), stored("c", "Search")]);
  const ids = (entries: { id: string }[]) => entries.map(({ id }) => id);

  it("leaves out the finished features", () => {
    expect(ids(openFeatures(features))).toEqual(["b", "c"]);
  });

  it("puts the finished features after the open features, each group in list order", () => {
    expect(ids(openFirst(features))).toEqual(["b", "c", "a"]);
  });
});

describe("featureRemovalText", () => {
  it("says how many tasks move to No feature", () => {
    expect(featureRemovalText("Checkout", 3)).toBe("Remove Checkout? Its 3 tasks move to No feature.");
    expect(featureRemovalText("Checkout", 1)).toBe("Remove Checkout? Its 1 task moves to No feature.");
    expect(featureRemovalText("Checkout", 0)).toBe("Remove Checkout? It has no tasks.");
  });
});
