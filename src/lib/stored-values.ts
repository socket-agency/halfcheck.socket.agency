type BrowserStorage = Pick<Storage, "getItem" | "setItem">;

export interface StoredValues {
  read(key: string): string | null;
  write(key: string, value: string): void;
}

export function createStoredValues(storage: () => BrowserStorage): StoredValues {
  const keptForThisPage = new Map<string, string>();
  return {
    read(key) {
      const kept = keptForThisPage.get(key);
      if (kept !== undefined) return kept;
      try {
        return storage().getItem(key);
      } catch {
        return null;
      }
    },
    write(key, value) {
      try {
        storage().setItem(key, value);
        keptForThisPage.delete(key);
      } catch {
        keptForThisPage.set(key, value);
      }
    },
  };
}
