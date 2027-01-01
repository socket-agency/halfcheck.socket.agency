import { describe, expect, it } from "vitest";
import { featureIdOfNewTask, featureRemovalText, knownFeatureIds, openFeatures, openFirst, withFeatureColors, withoutFeature, withStoredFeature } from "@/lib/feature-view";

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

describe("withStoredFeature", () => {
  const list = [stored("a", "Checkout"), stored("b", "Onboarding")];

  it("adds a new feature in the last place, as the server lists it", () => {
    const added = stored("c", "Search");
    expect(withStoredFeature(withFeatureColors(list), added)).toEqual(withFeatureColors([...list, added]));
  });

  it("gives a known feature its new name and state, and keeps its place and color", () => {
    const changed = stored("a", "Cart", new Date(0));
    expect(withStoredFeature(withFeatureColors(list), changed)).toEqual(withFeatureColors([changed, list[1]]));
  });
});

describe("withoutFeature", () => {
  it("drops the feature and colors the rest as the server will list them", () => {
    const [first, ...rest] = [stored("a", "Checkout"), stored("b", "Onboarding"), stored("c", "Search")];
    expect(withoutFeature(withFeatureColors([first, ...rest]), first.id)).toEqual(withFeatureColors(rest));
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

describe("knownFeatureIds", () => {
  const features = withFeatureColors([stored("a", "Checkout", new Date(0)), stored("b", "Onboarding")]);

  it("keeps the features of the project, finished features included, and No feature", () => {
    expect(knownFeatureIds(["a", "b", "none"], features)).toEqual(["a", "b", "none"]);
  });

  it("drops an id that the project no longer has", () => {
    expect(knownFeatureIds(["gone", "b"], features)).toEqual(["b"]);
    expect(knownFeatureIds(["gone"], features)).toBeUndefined();
  });

  it("is nothing without a filter, or on a project without features", () => {
    expect(knownFeatureIds(undefined, features)).toBeUndefined();
    expect(knownFeatureIds(["none"], [])).toBeUndefined();
  });
});

describe("featureIdOfNewTask", () => {
  const features = withFeatureColors([stored("a", "Checkout", new Date(0)), stored("b", "Onboarding"), stored("c", "Search")]);

  it("is the open feature that the filter names alone", () => {
    expect(featureIdOfNewTask(["b"], features)).toBe("b");
  });

  it("is empty for a finished feature, which a task cannot get", () => {
    expect(featureIdOfNewTask(["a"], features)).toBeNull();
  });

  it("is empty for No feature, for several features and without a filter", () => {
    expect(featureIdOfNewTask(["none"], features)).toBeNull();
    expect(featureIdOfNewTask(["b", "c"], features)).toBeNull();
    expect(featureIdOfNewTask(["a", "b"], features)).toBeNull();
    expect(featureIdOfNewTask(undefined, features)).toBeNull();
  });
});
