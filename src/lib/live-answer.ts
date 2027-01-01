export const FAILURES_BEFORE_ERROR = 3;
export const ANSWER_TIMEOUT_MS = 20_000;

export function answerDeadline(cancel?: AbortSignal): AbortSignal {
  const deadline = new AbortController();
  if (cancel?.aborted) {
    deadline.abort(cancel.reason);
    return deadline.signal;
  }
  const timer = setTimeout(() => deadline.abort(new DOMException("The request took too long", "TimeoutError")), ANSWER_TIMEOUT_MS);
  deadline.signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  cancel?.addEventListener("abort", () => deadline.abort(cancel.reason), { once: true });
  return deadline.signal;
}

export type FollowAnswer = "changed" | "unchanged" | "missed" | "ended";

export function createAnswerGuard() {
  let localChanges = 0;
  let savesUnderWay = 0;
  let held = false;
  let requestsStarted = 0;
  let newestAccepted = 0;

  const changed = () => {
    localChanges += 1;
  };

  return {
    changed,
    hold(value: boolean) {
      held = value;
    },
    async whileSaving<T>(save: () => Promise<T>): Promise<T> {
      savesUnderWay += 1;
      changed();
      try {
        return await save();
      } finally {
        savesUnderWay -= 1;
        changed();
      }
    },
    startRequest() {
      const changesSeen = localChanges;
      requestsStarted += 1;
      const order = requestsStarted;
      const isCurrent = () => !held && savesUnderWay === 0 && localChanges === changesSeen && order > newestAccepted;
      return {
        isCurrent,
        accept(): boolean {
          if (!isCurrent()) return false;
          newestAccepted = order;
          return true;
        },
      };
    },
  };
}

export function sameContent(a: object, b: object): boolean {
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const fields = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...fields].every((field) => left[field] === right[field] || JSON.stringify(left[field]) === JSON.stringify(right[field]));
}

export function keepUnchanged<T extends { id: string }>(shown: T[], fresh: readonly T[]): T[] {
  const shownById = new Map(shown.map((item) => [item.id, item]));
  const next = fresh.map((item) => {
    const before = shownById.get(item.id);
    return before && sameContent(before, item) ? before : item;
  });
  const nothingNew = next.length === shown.length && next.every((item) => shownById.get(item.id) === item);
  return nothingNew ? shown : next;
}
