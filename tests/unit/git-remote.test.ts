import { describe, expect, it } from "vitest";
import { normalizeRemote } from "@/lib/git-remote";

describe("normalizeRemote", () => {
  it("gives every spelling of one remote the same value", () => {
    for (const spelling of [
      "git@github.com:Org/repo.git",
      "git@github.com:/Org/repo.git",
      "github.com:Org/repo",
      "https://github.com/Org/repo",
      "https://github.com/Org/repo/",
      "http://github.com:80/Org/repo.git",
      "https://github.com:443/Org/repo.git",
      "ssh://git@github.com/Org/repo.git",
      "ssh://git@github.com:22/Org/repo.git",
      "git://github.com:9418/Org/repo.git",
      "https://user:token@github.com/Org/repo.git/",
      "  https://GitHub.com/Org/repo.git\n",
      "git@GITHUB.com:Org/repo.git",
      "github.com/Org/repo",
    ]) {
      expect(normalizeRemote(spelling), spelling).toBe("github.com/Org/repo");
    }
  });

  it("reads what follows the colon of `user@host:` as a path, even when it is a number", () => {
    expect(normalizeRemote("git@github.com:123456/repo.git")).toBe("github.com/123456/repo");
    expect(normalizeRemote("https://github.com/123456/repo")).toBe("github.com/123456/repo");
  });

  it("keeps nested groups and a port that is not the default port", () => {
    expect(normalizeRemote("git@gitlab.example.com:group/sub/repo.git")).toBe("gitlab.example.com/group/sub/repo");
    expect(normalizeRemote("ssh://git@git.example.com:2222/Org/repo.git")).toBe("git.example.com:2222/Org/repo");
  });

  it("returns a normalized value unchanged", () => {
    for (const value of ["github.com/Org/repo", "git.example.com:2222/Org/repo"]) {
      expect(normalizeRemote(value)).toBe(value);
    }
  });

  it("never keeps a user name, a token or a query", () => {
    for (const secret of [
      "https://token@github.com/Org/repo",
      "https://user:token@github.com/Org/repo",
      "https://github.com/Org/repo?access=token",
      "https://github.com/Org/repo#token",
      "user:token@github.com:Org/repo.git",
      "user:token@github.com/Org/repo.git",
      "user.name:to/token@github.com:Org/repo.git",
      "user.name:to/token@github.com/Org/repo.git",
    ]) {
      expect(normalizeRemote(secret) ?? "", secret).not.toMatch(/token|user/);
    }
  });

  it("returns null for text that is not a remote", () => {
    for (const text of [
      "",
      "   ",
      "repo",
      "Org/repo",
      "/Users/me/code/repo",
      "~/code/repo",
      "./repo",
      "../repo",
      "C:\\code",
      "C:/code/repo",
      "file:///Users/me/code/repo",
      "https://github.com",
      "https://github.com/.git",
      "git@github.com:",
      "our new api",
      "https://github.com/Org/my repo",
      "https://",
    ]) {
      expect(normalizeRemote(text), text).toBeNull();
    }
  });
});
