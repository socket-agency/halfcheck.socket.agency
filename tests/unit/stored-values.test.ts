import { describe, expect, it } from "vitest";
import { createStoredValues } from "@/lib/stored-values";

function browserStorage(refuses = false) {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem(key: string, value: string) {
      if (refuses) throw new Error("The quota is full");
      kept.set(key, value);
    },
  };
}

describe("createStoredValues", () => {
  it("reads and writes what the browser stores", () => {
    const storage = browserStorage();
    const values = createStoredValues(() => storage);
    expect(values.read("view")).toBeNull();
    values.write("view", "lanes");
    expect(storage.kept.get("view")).toBe("lanes");
    expect(values.read("view")).toBe("lanes");
  });

  it("keeps a value for the open page when the browser refuses to store it", () => {
    const values = createStoredValues(() => browserStorage(true));
    values.write("view", "lanes");
    expect(values.read("view")).toBe("lanes");
    expect(values.read("other")).toBeNull();
  });

  it("keeps a value for the open page when the browser has no storage at all", () => {
    const values = createStoredValues(() => {
      throw new Error("Storage is disabled");
    });
    expect(values.read("view")).toBeNull();
    values.write("view", "lanes");
    expect(values.read("view")).toBe("lanes");
  });

  it("goes back to the browser's value once the browser stores again", () => {
    const storage = browserStorage(true);
    const values = createStoredValues(() => storage);
    values.write("view", "lanes");
    storage.setItem = (key, value) => void storage.kept.set(key, value);
    values.write("view", "columns");
    storage.kept.set("view", "lanes");
    expect(values.read("view")).toBe("lanes");
  });
});
