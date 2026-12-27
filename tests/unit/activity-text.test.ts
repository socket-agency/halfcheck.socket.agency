import { describe, expect, it } from "vitest";
import { isMigrationArchive, resolvePersonRef } from "@/lib/activity-text";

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
