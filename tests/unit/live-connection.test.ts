import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LASTING_STREAM_MS, RETRY_REFUSED_MS, SILENCE_MS, startLiveConnection } from "@/lib/live-connection";
import { createLiveFeed, type LiveChange, type LiveSignal } from "@/lib/live-feed";
import { STOP_AFTER_MS } from "@/lib/live-refresh";

const MINUTE = 60_000;
const taskChanged: LiveChange = { kind: "task", projectId: "p1" };
const agencyChanged: LiveChange = { kind: "structure", projectId: null };
const [CONNECTING, OPEN, CLOSED] = [0, 1, 2];

class FakeDocument extends EventTarget {
  hidden = false;
  show(visible: boolean) {
    this.hidden = !visible;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

class FakeSource extends EventTarget {
  readyState = CONNECTING;
  constructor(readonly url: string) {
    super();
  }
  close() {
    this.readyState = CLOSED;
  }
  answer() {
    this.readyState = OPEN;
    this.dispatchEvent(new Event("open"));
  }
  drop(readyState: number) {
    this.readyState = readyState;
    this.dispatchEvent(new Event("error"));
  }
  ping() {
    this.dispatchEvent(new MessageEvent("ping", { data: "{}" }));
  }
  tick(change: LiveChange) {
    this.dispatchEvent(new MessageEvent("changed", { data: JSON.stringify(change) }));
  }
}

describe("startLiveConnection", () => {
  let sources: FakeSource[];
  let signals: LiveSignal[];
  let page: { window: EventTarget; document: FakeDocument };
  let stop: () => void;

  const latest = () => sources[sources.length - 1];
  const working = () => sources.filter((source) => source.readyState !== CLOSED).length;

  beforeEach(() => {
    vi.useFakeTimers();
    sources = [];
    signals = [];
    page = { window: new EventTarget(), document: new FakeDocument() };
    const feed = createLiveFeed();
    feed.listen((signal) => signals.push(signal));
    stop = startLiveConnection("/events", { ...page, feed }, (url) => {
      sources.push(new FakeSource(url));
      return latest();
    });
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it("passes the changes on while it is connected", () => {
    expect(latest().url).toBe("/events");
    expect(signals).toEqual([]);
    latest().answer();
    latest().tick(taskChanged);
    latest().tick(agencyChanged);
    expect(signals).toEqual(["connected", taskChanged, agencyChanged]);
  });

  it("leaves it to the browser to connect again after a stream that lasted", () => {
    latest().answer();
    vi.advanceTimersByTime(20_000);
    latest().ping();
    vi.advanceTimersByTime(LASTING_STREAM_MS - 20_000);
    latest().drop(CONNECTING);
    latest().answer();
    expect(signals).toEqual(["connected", "disconnected", "connected"]);
    expect(sources).toHaveLength(1);
  });

  it("waits longer each time before it connects again after streams that ended early", () => {
    for (const wait of [2_000, 4_000, 8_000, 16_000, 32_000, RETRY_REFUSED_MS, RETRY_REFUSED_MS]) {
      const before = sources.length;
      latest().answer();
      vi.advanceTimersByTime(1_000);
      latest().drop(CONNECTING);
      expect(working()).toBe(0);
      vi.advanceTimersByTime(wait - 1);
      expect(sources).toHaveLength(before);
      vi.advanceTimersByTime(1);
      expect(sources).toHaveLength(before + 1);
    }
  });

  it("forgets the longer wait after a stream that lasted", () => {
    latest().answer();
    latest().drop(CONNECTING);
    vi.advanceTimersByTime(2_000);
    latest().answer();
    vi.advanceTimersByTime(20_000);
    latest().ping();
    vi.advanceTimersByTime(LASTING_STREAM_MS - 20_000);
    latest().drop(CONNECTING);
    expect(working()).toBe(1);
    latest().answer();
    latest().drop(CONNECTING);
    vi.advanceTimersByTime(2_000);
    expect(sources).toHaveLength(3);
  });

  it("tries again after a while when the server refused", () => {
    latest().drop(CLOSED);
    vi.advanceTimersByTime(RETRY_REFUSED_MS - 1);
    expect(sources).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sources).toHaveLength(2);
  });

  it("closes while the tab is hidden and opens when it is visible again", () => {
    latest().answer();
    page.document.show(false);
    expect(working()).toBe(0);
    expect(signals).toEqual(["connected", "disconnected"]);
    page.window.dispatchEvent(new Event("focus"));
    expect(working()).toBe(0);
    page.document.show(true);
    expect(working()).toBe(1);
  });

  it("does not try again while the tab is hidden", () => {
    latest().drop(CLOSED);
    page.document.show(false);
    vi.advanceTimersByTime(5 * RETRY_REFUSED_MS);
    expect(working()).toBe(0);
  });

  it("opens a new connection when the network comes back, and keeps a single connection", () => {
    latest().answer();
    page.window.dispatchEvent(new Event("online"));
    expect(sources).toHaveLength(2);
    expect(working()).toBe(1);
    page.window.dispatchEvent(new Event("focus"));
    expect(working()).toBe(1);
  });

  it("closes on a page that nobody has touched for a long time, and opens on the next action", () => {
    latest().answer();
    vi.advanceTimersByTime(STOP_AFTER_MS - MINUTE);
    page.window.dispatchEvent(new Event("keydown"));
    vi.advanceTimersByTime(STOP_AFTER_MS - MINUTE);
    expect(working()).toBe(1);
    vi.advanceTimersByTime(MINUTE);
    expect(working()).toBe(0);
    page.window.dispatchEvent(new Event("pointerdown"));
    expect(working()).toBe(1);
  });

  it("opens a new connection when the open connection has been silent for too long", () => {
    expect(SILENCE_MS).toBe(45_000);
    latest().answer();
    vi.advanceTimersByTime(SILENCE_MS - 1);
    expect(sources).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sources).toHaveLength(2);
    expect(working()).toBe(1);
    expect(signals).toEqual(["connected", "disconnected"]);
    latest().answer();
    expect(signals).toEqual(["connected", "disconnected", "connected"]);
  });

  it.each<[string, (source: FakeSource) => void]>([
    ["a ping", (source) => source.ping()],
    ["a change", (source) => source.tick(taskChanged)],
  ])("keeps a connection that brings %s now and then", (_, bring) => {
    latest().answer();
    for (let times = 0; times < 5; times += 1) {
      vi.advanceTimersByTime(SILENCE_MS - 1);
      bring(latest());
    }
    expect(sources).toHaveLength(1);
  });

  it("notices within seconds that a laptop slept through the silence", () => {
    latest().answer();
    vi.setSystemTime(Date.now() + 10 * MINUTE);
    vi.advanceTimersByTime(5_000);
    expect(sources).toHaveLength(2);
    expect(working()).toBe(1);
  });

  it("does not take a hidden tab or a refused connection for a silent connection", () => {
    latest().answer();
    page.document.show(false);
    vi.advanceTimersByTime(5 * SILENCE_MS);
    expect(sources).toHaveLength(1);
    page.document.show(true);
    latest().drop(CLOSED);
    vi.advanceTimersByTime(RETRY_REFUSED_MS - 1);
    expect(sources).toHaveLength(2);
  });

  it("stops for good", () => {
    latest().answer();
    stop();
    page.window.dispatchEvent(new Event("focus"));
    page.document.show(true);
    vi.advanceTimersByTime(STOP_AFTER_MS);
    expect(working()).toBe(0);
    expect(signals).toEqual(["connected", "disconnected"]);
  });
});
