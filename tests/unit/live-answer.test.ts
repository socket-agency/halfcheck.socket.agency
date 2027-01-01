import { afterEach, describe, expect, it, vi } from "vitest";
import { ANSWER_TIMEOUT_MS, answerDeadline, createAnswerGuard, keepUnchanged, sameContent } from "@/lib/live-answer";

describe("createAnswerGuard", () => {
  it("accepts an answer when nothing happened in between", () => {
    expect(createAnswerGuard().startRequest().accept()).toBe(true);
  });

  it("drops an answer that was asked for before a local change", () => {
    const guard = createAnswerGuard();
    const request = guard.startRequest();
    guard.changed();
    expect(request.accept()).toBe(false);
    expect(guard.startRequest().accept()).toBe(true);
  });

  it("drops an answer that arrives while a change is still being saved", async () => {
    const guard = createAnswerGuard();
    let saved = () => {};
    const saving = guard.whileSaving(() => new Promise<void>((resolve) => (saved = resolve)));
    const request = guard.startRequest();
    expect(request.accept()).toBe(false);
    saved();
    await saving;
  });

  it("drops an answer that was asked for during a save and arrives after it", async () => {
    const guard = createAnswerGuard();
    let saved = () => {};
    const saving = guard.whileSaving(() => new Promise<void>((resolve) => (saved = resolve)));
    const request = guard.startRequest();
    saved();
    await saving;
    expect(request.accept()).toBe(false);
  });

  it("accepts answers again after a save that failed", async () => {
    const guard = createAnswerGuard();
    await expect(guard.whileSaving(() => Promise.reject(new Error("refused")))).rejects.toThrow("refused");
    expect(guard.startRequest().accept()).toBe(true);
  });

  it("drops answers while the list is held, for example by a drag", () => {
    const guard = createAnswerGuard();
    const request = guard.startRequest();
    guard.hold(true);
    expect(request.accept()).toBe(false);
    guard.hold(false);
    expect(guard.startRequest().accept()).toBe(true);
  });

  it("drops an older answer that arrives after a newer answer", () => {
    const guard = createAnswerGuard();
    const older = guard.startRequest();
    const newer = guard.startRequest();
    expect(newer.accept()).toBe(true);
    expect(older.accept()).toBe(false);
  });
});

describe("sameContent", () => {
  it("treats a date and its JSON text as equal", () => {
    expect(sameContent({ at: new Date("2027-01-01T10:00:00.123Z") }, { at: "2027-01-01T10:00:00.123Z" })).toBe(true);
  });

  it("sees a field that only one side has", () => {
    expect(sameContent({ id: "a" }, { id: "a", note: "new" })).toBe(false);
  });
});

describe("keepUnchanged", () => {
  const a = { id: "a", title: "A" };
  const b = { id: "b", title: "B" };

  it("keeps the same list when the answer holds the same items, in any order", () => {
    const shown = [a, b];
    expect(keepUnchanged(shown, [{ ...b }, { ...a }])).toBe(shown);
  });

  it("keeps the items that did not change, and takes the changed item", () => {
    const next = keepUnchanged([a, b], [{ ...a }, { ...b, title: "B2" }]);
    expect(next[0]).toBe(a);
    expect(next[1]).toEqual({ id: "b", title: "B2" });
  });

  it("drops an item that is gone and adds a new item", () => {
    expect(keepUnchanged([a, b], [{ ...b }, { id: "c", title: "C" }]).map((item) => item.id)).toEqual(["b", "c"]);
  });
});

describe("answerDeadline", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("works in a browser that cannot combine signals", () => {
    vi.stubGlobal("AbortSignal", Object.assign(Object.create(AbortSignal), { any: undefined }));
    const cancel = new AbortController();
    const deadline = answerDeadline(cancel.signal);
    expect(deadline.aborted).toBe(false);
    cancel.abort();
    expect(deadline.aborted).toBe(true);
    expect(answerDeadline().aborted).toBe(false);
  });

  it("ends a request that takes too long", () => {
    vi.useFakeTimers();
    const deadline = answerDeadline();
    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS - 1);
    expect(deadline.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(deadline.aborted).toBe(true);
    expect((deadline.reason as Error).name).toBe("TimeoutError");
  });

  it("is already ended for a request that was cancelled before it started", () => {
    const cancel = new AbortController();
    cancel.abort();
    expect(answerDeadline(cancel.signal).aborted).toBe(true);
  });
});
