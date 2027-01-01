import { describe, expect, it } from "vitest";
import { knownRepositoryIds, removalText, selectedRepository, withColors } from "@/lib/repository-view";

describe("removalText", () => {
  it("says how many tasks move to General", () => {
    expect(removalText("iOS", 3)).toBe("Remove iOS? Its 3 tasks move to General.");
    expect(removalText("iOS", 1)).toBe("Remove iOS? Its 1 task moves to General.");
  });

  it("says that no task is affected when the repository is empty", () => {
    expect(removalText("iOS", 0)).toBe("Remove iOS? It has no tasks.");
  });
});

describe("selectedRepository", () => {
  const repositories = withColors([
    { id: "5f0c2f4e-3d0b-4a53-9f5a-0f3f5f0c2f4e", name: "iOS" },
    { id: "6a1d3a5f-4e1c-4b64-8a6b-1a4a6a1d3a5f", name: "Web" },
  ]);
  const [ios, web] = repositories;

  it("is the repository, or General, when the filter names nothing else", () => {
    expect(selectedRepository([web.id], repositories)).toBe(web);
    expect(selectedRepository(["none"], repositories)).toMatchObject({ id: "none", name: "General" });
  });

  it("is nothing when the filter is empty or names several", () => {
    expect(selectedRepository(undefined, repositories)).toBeNull();
    expect(selectedRepository([ios.id, web.id], repositories)).toBeNull();
    expect(selectedRepository([ios.id, "none"], repositories)).toBeNull();
  });

  it("ignores an id that the project no longer has", () => {
    const gone = "00000000-0000-4000-8000-000000000000";
    expect(selectedRepository([gone, ios.id], repositories)).toBe(ios);
    expect(knownRepositoryIds([gone, ios.id], repositories)).toEqual([ios.id]);
    expect(knownRepositoryIds([gone], repositories)).toBeUndefined();
    expect(knownRepositoryIds([ios.id, "none"], repositories)).toEqual([ios.id, "none"]);
    expect(knownRepositoryIds(undefined, repositories)).toBeUndefined();
  });

  it("is nothing for a repository that the project does not have", () => {
    expect(selectedRepository(["00000000-0000-4000-8000-000000000000"], repositories)).toBeNull();
    expect(selectedRepository(["none"], [])).toBeNull();
  });
});

describe("withColors", () => {
  it("passes on only the id, the name and a color of a stored repository", () => {
    const stored = {
      id: "5f0c2f4e-3d0b-4a53-9f5a-0f3f5f0c2f4e",
      projectId: "6a1d3a5f-4e1c-4b64-8a6b-1a4a6a1d3a5f",
      name: "iOS",
      remote: "github.com/org/ios",
      position: 1,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    };
    expect(withColors([stored])).toEqual([{ id: stored.id, name: "iOS", color: expect.stringMatching(/^#/) }]);
  });
});
