import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUSY_DELAY_MS, IDLE_DELAY_MS, QUIET_DELAY_MS, STOP_AFTER_MS, refreshDelay, startLiveRefresh } from "@/lib/live-refresh";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

class FakeDocument extends EventTarget {
  hidden = false;
  show(visible: boolean) {
    this.hidden = !visible;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

describe("refreshDelay", () => {
  it.each([
    [0, 5 * SECOND],
    [59 * SECOND, 5 * SECOND],
    [MINUTE, 15 * SECOND],
    [5 * MINUTE - 1, 15 * SECOND],
    [5 * MINUTE, 30 * SECOND],
    [60 * MINUTE, 30 * SECOND],
  ])("after %i ms without a change waits %i ms", (quietForMs, delay) => {
    expect(refreshDelay(quietForMs)).toBe(delay);
  });
});

describe("startLiveRefresh", () => {
  let page: { window: EventTarget; document: FakeDocument };
  let stop: () => void;
  const refetch = vi.fn<(signal: AbortSignal) => Promise<boolean | "ended">>();

  beforeEach(() => {
    vi.useFakeTimers();
    refetch.mockReset().mockResolvedValue(false);
    page = { window: new EventTarget(), document: new FakeDocument() };
    stop = startLiveRefresh(refetch, page);
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  const callsDuring = async (ms: number) => {
    refetch.mockClear();
    await vi.advanceTimersByTimeAsync(ms);
    return refetch.mock.calls.length;
  };

  it("fetches every few seconds while the tab is visible", async () => {
    expect(await callsDuring(3 * BUSY_DELAY_MS)).toBe(3);
  });

  it("does not fetch while the tab is hidden, and fetches at once when it is visible again", async () => {
    page.document.show(false);
    expect(await callsDuring(10 * MINUTE)).toBe(0);
    page.document.show(true);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("does not fetch for a network that comes back while the tab is hidden", async () => {
    page.document.show(false);
    page.window.dispatchEvent(new Event("online"));
    expect(await callsDuring(MINUTE)).toBe(0);
  });

  it.each(["focus", "online"])("fetches at once on %s", async (name) => {
    refetch.mockClear();
    page.window.dispatchEvent(new Event(name));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("slows down while nothing changes", async () => {
    await callsDuring(MINUTE + QUIET_DELAY_MS);
    expect(await callsDuring(MINUTE)).toBe(MINUTE / QUIET_DELAY_MS);
    await callsDuring(5 * MINUTE);
    expect(await callsDuring(3 * MINUTE)).toBe((3 * MINUTE) / IDLE_DELAY_MS);
  });

  it("speeds up again after a change", async () => {
    await callsDuring(10 * MINUTE);
    refetch.mockResolvedValueOnce(true);
    await callsDuring(IDLE_DELAY_MS);
    expect(await callsDuring(3 * BUSY_DELAY_MS)).toBeGreaterThanOrEqual(2);
  });

  it.each(["pointerdown", "keydown"])("speeds up again when the person acts: %s", async (name) => {
    await callsDuring(10 * MINUTE);
    page.window.dispatchEvent(new Event(name));
    expect(await callsDuring(BUSY_DELAY_MS)).toBe(1);
  });

  it("does not put off the next fetch while the person keeps typing", async () => {
    refetch.mockClear();
    for (let second = 0; second < 10; second += 1) {
      page.window.dispatchEvent(new Event("keydown"));
      await vi.advanceTimersByTimeAsync(SECOND);
    }
    expect(refetch).toHaveBeenCalledTimes(2);
  });

  it("stops asking when nobody has touched the page for a long time, and asks at once on the next action", async () => {
    await callsDuring(STOP_AFTER_MS);
    expect(await callsDuring(10 * MINUTE)).toBe(0);
    page.window.dispatchEvent(new Event("pointerdown"));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(await callsDuring(2 * BUSY_DELAY_MS)).toBe(2);
  });

  it("stops on an untouched page even while changes keep coming", async () => {
    refetch.mockResolvedValue(true);
    await callsDuring(STOP_AFTER_MS);
    expect(await callsDuring(MINUTE)).toBe(0);
  });

  it("stops asking when the answer says that access has ended, and tries once on return", async () => {
    refetch.mockResolvedValueOnce("ended");
    await callsDuring(BUSY_DELAY_MS);
    expect(await callsDuring(10 * MINUTE)).toBe(0);
    page.window.dispatchEvent(new Event("keydown"));
    expect(await callsDuring(MINUTE)).toBe(0);
    page.window.dispatchEvent(new Event("focus"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("never has two fetches under way", async () => {
    let answer: (changed: boolean) => void = () => {};
    refetch.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    page.window.dispatchEvent(new Event("focus"));
    page.window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(2 * BUSY_DELAY_MS);
    expect(refetch).toHaveBeenCalledTimes(1);
    answer(false);
    expect(await callsDuring(BUSY_DELAY_MS)).toBe(1);
  });

  const leaveHanging = () => {
    let answer: (changed: boolean | "ended") => void = () => {};
    refetch.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    return (value: boolean | "ended") => answer(value);
  };
  const lastSignal = () => refetch.mock.lastCall?.[0];

  it.each(["focus", "online"])("gives up a request that is stuck and asks again on %s", async (name) => {
    leaveHanging();
    await callsDuring(BUSY_DELAY_MS + 2 * SECOND);
    const stuck = lastSignal();
    page.window.dispatchEvent(new Event(name));
    expect(stuck?.aborted).toBe(true);
    expect(refetch).toHaveBeenCalledTimes(2);
    expect(lastSignal()?.aborted).toBe(false);
  });

  it("ignores the answer to a request that it gave up", async () => {
    const answerTooLate = leaveHanging();
    await callsDuring(BUSY_DELAY_MS + 2 * SECOND);
    page.window.dispatchEvent(new Event("focus"));
    answerTooLate("ended");
    expect(await callsDuring(2 * BUSY_DELAY_MS)).toBe(2);
  });

  it("cancels the request that is under way when it stops", async () => {
    leaveHanging();
    await callsDuring(BUSY_DELAY_MS);
    expect(lastSignal()?.aborted).toBe(false);
    stop();
    expect(lastSignal()?.aborted).toBe(true);
  });

  it("keeps going after a fetch that throws", async () => {
    refetch.mockRejectedValueOnce(new Error("broken"));
    expect(await callsDuring(2 * BUSY_DELAY_MS)).toBe(2);
  });

  it("stops for good, even in the middle of a fetch", async () => {
    let answer: (changed: boolean) => void = () => {};
    refetch.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    page.window.dispatchEvent(new Event("focus"));
    stop();
    answer(true);
    page.window.dispatchEvent(new Event("focus"));
    page.document.show(true);
    expect(await callsDuring(MINUTE)).toBe(0);
  });
});
