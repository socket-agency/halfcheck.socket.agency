import { describe, expect, it } from "vitest";
import { featureText, isMigrationArchive, repositoryText, resolvePersonRef, sessionText } from "@/lib/activity-text";

const names = new Map([["39320fe8-9cd3-4123-b683-7c8e70a80ddf", "Mykola"]]);

describe("resolvePersonRef", () => {
  it("names a person who is on the project", () => {
    expect(resolvePersonRef("39320fe8-9cd3-4123-b683-7c8e70a80ddf", names)).toEqual({ kind: "person", name: "Mykola" });
  });

  it("reads a legacy team value as the team, not as a missing person", () => {
    expect(resolvePersonRef("agency", names)).toEqual({ kind: "team", label: "the Agency team" });
    expect(resolvePersonRef("client", names)).toEqual({ kind: "team", label: "the Client team" });
  });

  it("reports an unknown id as a person who left", () => {
    expect(resolvePersonRef("00000000-0000-4000-8000-000000000000", names)).toEqual({ kind: "gone" });
  });

  it("returns nothing for a cleared value", () => {
    expect(resolvePersonRef(null, names)).toBeNull();
    expect(resolvePersonRef(undefined, names)).toBeNull();
  });
});

describe("isMigrationArchive", () => {
  it("recognises the entry that the multi-tenant migration wrote for an old reviewer", () => {
    expect(
      isMigrationArchive({ type: "reviewer_changed", newValue: null, metadata: { migration: "0012_multi_tenant" } }),
    ).toBe(true);
  });

  it("does not match a reviewer that a person removed", () => {
    expect(isMigrationArchive({ type: "reviewer_changed", newValue: null, metadata: null })).toBe(false);
    expect(isMigrationArchive({ type: "status_changed", newValue: null, metadata: { migration: "x" } })).toBe(false);
  });
});

describe("repositoryText", () => {
  const repositories = new Map([["5f0c2f4e-3d0b-4a53-9f5a-0f3f5f0c2f4e", "iOS app"]]);

  it("names a repository of the project", () => {
    expect(repositoryText("5f0c2f4e-3d0b-4a53-9f5a-0f3f5f0c2f4e", repositories)).toBe("iOS app");
  });

  it("calls a task without a repository General", () => {
    expect(repositoryText(null, repositories)).toBe("General");
  });

  it("says that a repository was deleted when its id is unknown", () => {
    expect(repositoryText("00000000-0000-4000-8000-000000000000", repositories)).toBe("a deleted repository");
  });
});

describe("featureText", () => {
  const features = new Map([["5f0c2f4e-3d0b-4a53-9f5a-0f3f5f0c2f4e", "Checkout"]]);

  it("names a feature of the project", () => {
    expect(featureText("5f0c2f4e-3d0b-4a53-9f5a-0f3f5f0c2f4e", features)).toBe("Checkout");
  });

  it("says No feature for a task without a feature", () => {
    expect(featureText(null, features)).toBe("No feature");
  });

  it("says that a feature was deleted when its id is unknown", () => {
    expect(featureText("00000000-0000-4000-8000-000000000000", features)).toBe("a deleted feature");
  });
});

describe("sessionText", () => {
  const sessions = new Map([["5f0c2f4e-3d0b-4a53-9f5a-0f3f5f0c2f4e", "Build search"]]);

  it("names a session of the project", () => {
    expect(sessionText("5f0c2f4e-3d0b-4a53-9f5a-0f3f5f0c2f4e", sessions)).toBe("Build search");
  });

  it("says no session for a task without a session", () => {
    expect(sessionText(null, sessions)).toBe("no session");
  });

  it("says that a session was deleted when its id is unknown", () => {
    expect(sessionText("00000000-0000-4000-8000-000000000000", sessions)).toBe("a deleted session");
  });
});
