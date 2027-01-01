export type ChangeKind = "task" | "structure";

export interface Change {
  kind: ChangeKind;
  projectId: string | null;
  userId: string | null;
}

export interface ChangeFeed {
  publish(agencyId: string, change: Change): Promise<void>;
  subscribe(agencyId: string, onChange: (change: Change) => void, onLost: (reason: Error) => void): Promise<() => void>;
}
