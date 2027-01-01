import type { Change, ChangeFeed } from "./types";

export function createMemoryFeed(): ChangeFeed {
  const listenersByAgency = new Map<string, Set<(change: Change) => void>>();

  return {
    async publish(agencyId, change) {
      for (const listener of [...(listenersByAgency.get(agencyId) ?? [])]) listener(change);
    },
    async subscribe(agencyId, onChange) {
      const listeners = listenersByAgency.get(agencyId) ?? new Set();
      listenersByAgency.set(agencyId, listeners.add(onChange));
      return () => {
        listeners.delete(onChange);
      };
    },
  };
}
