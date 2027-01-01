import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveFeed, type LiveChange, type LiveFeed } from "@/lib/live-feed";
import {
  BUSY_DELAY_MS,
  CONNECTED_DELAY_MS,
  IDLE_DELAY_MS,
  OVERVIEW_PACE,
  QUIET_DELAY_MS,
  STOP_AFTER_MS,
  STRUCTURE_ONLY,
  TICK_SETTLE_MS,
  refreshDelay,
  startLiveRefresh,
  type Refetched,
} from "@/lib/live-refresh";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const taskIn = (projectId: string): LiveChange => ({ kind: "task", projectId });
const structure: LiveChange = { kind: "structure", projectId: null };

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
  let page: { window: EventTarget; document: FakeDocument; feed: LiveFeed };
  let stop: () => void;
  const refetch = vi.fn<(signal: AbortSignal) => Promise<Refetched>>();

  beforeEach(() => {
    vi.useFakeTimers();
    refetch.mockReset().mockResolvedValue(false);
    page = { window: new EventTarget(), document: new FakeDocument(), feed: createLiveFeed() };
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
    page.feed.connected();
    page.feed.changed(taskIn("p1"));
    expect(await callsDuring(MINUTE)).toBe(0);
  });

  describe("while changes are pushed", () => {
    const connect = async () => {
      page.feed.connected();
      await vi.advanceTimersByTimeAsync(TICK_SETTLE_MS);
    };

    it("fetches once when the connection opens, because changes may have been missed", async () => {
      page.feed.connected();
      expect(await callsDuring(TICK_SETTLE_MS)).toBe(1);
      expect(await callsDuring(BUSY_DELAY_MS)).toBe(0);
    });

    it("fetches once when it starts on a connection that is already open", async () => {
      stop();
      page.feed.connected();
      stop = startLiveRefresh(refetch, page);
      expect(await callsDuring(TICK_SETTLE_MS)).toBe(1);
      expect(await callsDuring(BUSY_DELAY_MS)).toBe(0);
    });

    it("fetches at once after a change", async () => {
      await connect();
      page.feed.changed(taskIn("p1"));
      expect(await callsDuring(TICK_SETTLE_MS)).toBe(1);
    });

    it("makes one fetch of several changes within a short moment", async () => {
      await connect();
      for (let change = 0; change < 5; change += 1) page.feed.changed(taskIn("p1"));
      expect(await callsDuring(SECOND)).toBe(1);
    });

    it("fetches again after the fetch that was under way when the change came", async () => {
      await connect();
      const answer = leaveHanging();
      page.feed.changed(taskIn("p1"));
      await callsDuring(TICK_SETTLE_MS);
      page.feed.changed(taskIn("p1"));
      expect(await callsDuring(SECOND)).toBe(0);
      answer(false);
      expect(await callsDuring(TICK_SETTLE_MS)).toBe(1);
      expect(await callsDuring(BUSY_DELAY_MS)).toBe(0);
    });

    it("leaves out a change of a project that is not shown", async () => {
      stop();
      stop = startLiveRefresh(refetch, page, { shows: ({ projectId }) => projectId === "p1" });
      await connect();
      page.feed.changed(taskIn("p2"));
      page.feed.changed(structure);
      expect(await callsDuring(SECOND)).toBe(0);
      page.feed.changed(taskIn("p1"));
      expect(await callsDuring(SECOND)).toBe(1);
    });

    it("asks only once a minute on its own, and no more often for a person who acts", async () => {
      await connect();
      refetch.mockClear();
      for (let second = 0; second < (2 * CONNECTED_DELAY_MS) / SECOND; second += 1) {
        page.window.dispatchEvent(new Event("keydown"));
        await vi.advanceTimersByTimeAsync(SECOND);
      }
      expect(CONNECTED_DELAY_MS).toBe(MINUTE);
      expect(refetch).toHaveBeenCalledTimes(2);
    });

    it("tries again soon when an answer could not be used", async () => {
      await connect();
      refetch.mockResolvedValueOnce("missed");
      page.feed.changed(taskIn("p1"));
      await callsDuring(TICK_SETTLE_MS);
      expect(await callsDuring(BUSY_DELAY_MS)).toBe(1);
      expect(await callsDuring(BUSY_DELAY_MS)).toBe(0);
    });

    it("goes back to asking every few seconds when the connection is lost", async () => {
      await connect();
      page.feed.disconnected();
      expect(await callsDuring(3 * BUSY_DELAY_MS)).toBe(3);
    });

    it("does not fetch for a change while the tab is hidden or after access has ended", async () => {
      await connect();
      page.document.show(false);
      page.feed.changed(taskIn("p1"));
      expect(await callsDuring(MINUTE)).toBe(0);
      refetch.mockResolvedValueOnce("ended");
      page.document.show(true);
      await callsDuring(SECOND);
      page.feed.changed(taskIn("p1"));
      expect(await callsDuring(MINUTE)).toBe(0);
    });
  });

  describe("at the pace of an overview", () => {
    beforeEach(() => {
      stop();
      stop = startLiveRefresh(refetch, page, { pace: OVERVIEW_PACE });
    });

    it("asks once a minute, connected or not", async () => {
      expect(await callsDuring(2 * MINUTE)).toBe(2);
      page.feed.connected();
      await callsDuring(5 * SECOND);
      expect(await callsDuring(2 * MINUTE)).toBe(2);
    });

    it("gathers the changes of a whole second into one fetch", async () => {
      page.feed.connected();
      await callsDuring(5 * SECOND);
      refetch.mockClear();
      for (let change = 0; change < 5; change += 1) {
        page.feed.changed(taskIn("p1"));
        await vi.advanceTimersByTimeAsync(150);
      }
      await vi.advanceTimersByTimeAsync(SECOND);
      expect(refetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("for a value that shows only the structure of the agency", () => {
    beforeEach(() => {
      stop();
      stop = startLiveRefresh(refetch, page, STRUCTURE_ONLY);
    });

    const connect = async () => {
      page.feed.connected();
      expect(await callsDuring(5 * SECOND)).toBe(1);
    };

    it("does not fetch for a change of a task", async () => {
      await connect();
      page.feed.changed(taskIn("p1"));
      expect(await callsDuring(5 * SECOND)).toBe(0);
    });

    it("fetches for a change of the structure", async () => {
      await connect();
      page.feed.changed(structure);
      expect(await callsDuring(5 * SECOND)).toBe(1);
    });

    it("does not ask on its own while it is connected, and asks once each time the connection opens again", async () => {
      await connect();
      expect(await callsDuring(4 * MINUTE)).toBe(0);
      page.feed.disconnected();
      await vi.advanceTimersByTimeAsync(SECOND);
      await connect();
    });

    it("asks once a minute without a connection", async () => {
      expect(await callsDuring(2 * MINUTE)).toBe(2);
      await connect();
      page.feed.disconnected();
      expect(await callsDuring(2 * MINUTE)).toBe(2);
    });

    it("tries again soon when an answer could not be used", async () => {
      refetch.mockResolvedValueOnce("missed");
      page.feed.connected();
      await vi.advanceTimersByTimeAsync(SECOND);
      expect(await callsDuring(BUSY_DELAY_MS)).toBe(1);
    });
  });
});
