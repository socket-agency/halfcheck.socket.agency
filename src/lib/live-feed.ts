export type LiveSignal = "connected" | "disconnected" | { changedProjectId: string | null };

export function createLiveFeed() {
  let connected = false;
  const listeners = new Set<(signal: LiveSignal) => void>();

  const tell = (signal: LiveSignal) => {
    for (const listener of [...listeners]) listener(signal);
  };

  return {
    isConnected: () => connected,
    connected() {
      connected = true;
      tell("connected");
    },
    disconnected() {
      if (!connected) return;
      connected = false;
      tell("disconnected");
    },
    changed(projectId: string | null) {
      tell({ changedProjectId: projectId });
    },
    listen(listener: (signal: LiveSignal) => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type LiveFeed = ReturnType<typeof createLiveFeed>;

export const liveFeed = createLiveFeed();
