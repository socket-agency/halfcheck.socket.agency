import { describe, expect, it } from "vitest";
import * as profilePatch from "@/lib/profile-patch";

const current = { name: "Ada Lovelace", email: "ada@example.com" };

describe("profilePatch", () => {
  it("sends only the name when just the name changed, with no password", () => {
    expect(profilePatch.profilePatch(current, { name: "Ada L.", email: "ada@example.com" }, "")).toEqual({
      name: "Ada L.",
    });
  });

  it("sends the email with the current password when the email changed", () => {
    expect(profilePatch.profilePatch(current, { name: "Ada Lovelace", email: "Ada@New.example" }, "hunter22")).toEqual({
      email: "ada@new.example",
      currentPassword: "hunter22",
    });
  });

  it("returns null when nothing changed, ignoring surrounding whitespace and email case", () => {
    expect(profilePatch.profilePatch(current, { name: " Ada Lovelace ", email: "ADA@example.com" }, "")).toBeNull();
  });

  it("asks for the password before an email change can be sent", () => {
    expect(() => profilePatch.profilePatch(current, { name: "Ada Lovelace", email: "new@example.com" }, "")).toThrow(
      /current password/i,
    );
  });
});
