import { describe, expect, it } from "vitest";
import { isNewTaskKey } from "@/lib/new-task-key";

const press = (over: Partial<Parameters<typeof isNewTaskKey>[0]>) =>
  isNewTaskKey({ key: "n", code: "KeyN", metaKey: false, ctrlKey: false, altKey: false, repeat: false, ...over });

describe("isNewTaskKey", () => {
  it("is the letter N, with or without Caps Lock, wherever the layout has it", () => {
    expect(press({})).toBe(true);
    expect(press({ key: "N" })).toBe(true);
    expect(press({ key: "n", code: "KeyL" })).toBe(true);
  });

  it("is the same physical key on a layout without Latin letters", () => {
    expect(press({ key: "т", code: "KeyN" })).toBe(true);
    expect(press({ key: "н", code: "KeyY" })).toBe(false);
  });

  it("is no other letter that a Latin layout puts on that physical key", () => {
    expect(press({ key: "b", code: "KeyN" })).toBe(false);
  });

  it("leaves browser shortcuts and a held key alone", () => {
    expect(press({ metaKey: true })).toBe(false);
    expect(press({ ctrlKey: true })).toBe(false);
    expect(press({ altKey: true })).toBe(false);
    expect(press({ repeat: true })).toBe(false);
  });
});
