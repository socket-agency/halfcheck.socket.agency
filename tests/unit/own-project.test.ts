import { describe, expect, it } from "vitest";
import { ownProjectFirst, ownProjectSlug } from "@/lib/own-project";

describe("ownProjectSlug", () => {
  it("spells the app's host as a project slug", () => {
    expect(ownProjectSlug("https://halfcheck.socket.agency")).toBe("halfcheck-socket-agency");
    expect(ownProjectSlug("https://Board.Example.com:8443/path")).toBe("board-example-com");
  });

  it("names no project when the address is missing, broken or local", () => {
    expect(ownProjectSlug(undefined)).toBeNull();
    expect(ownProjectSlug("")).toBeNull();
    expect(ownProjectSlug("not an address")).toBeNull();
    expect(ownProjectSlug("http://localhost:3000")).toBeNull();
    expect(ownProjectSlug("http://127.0.0.1:3000")).toBeNull();
  });
});

describe("ownProjectFirst", () => {
  const projects = [{ slug: "atomo" }, { slug: "halfcheck-socket-agency" }, { slug: "zeta" }];

  it("lists the app's own project first and keeps the order of the rest", () => {
    expect(ownProjectFirst(projects, "halfcheck-socket-agency").map((project) => project.slug)).toEqual([
      "halfcheck-socket-agency",
      "atomo",
      "zeta",
    ]);
  });

  it("changes nothing for an agency that has no such project", () => {
    expect(ownProjectFirst(projects, "elsewhere-example-com")).toEqual(projects);
    expect(ownProjectFirst(projects, null)).toEqual(projects);
  });
});
