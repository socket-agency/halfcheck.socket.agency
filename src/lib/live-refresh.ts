import type { LiveChange, LiveFeed, LiveSignal } from "@/lib/live-feed";

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

export const BUSY_DELAY_MS = 5 * SECOND_MS;
export const QUIET_DELAY_MS = 15 * SECOND_MS;
export const IDLE_DELAY_MS = 30 * SECOND_MS;
export const QUIET_AFTER_MS = MINUTE_MS;
export const IDLE_AFTER_MS = 5 * MINUTE_MS;
export const STOP_AFTER_MS = 30 * MINUTE_MS;
export const CONNECTED_DELAY_MS = MINUTE_MS;
export const TICK_SETTLE_MS = 150;
const RECENT_REQUEST_MS = SECOND_MS;

export type Refetched = boolean | "missed" | "ended";

const RETURN_EVENTS = ["focus", "online"] as const;
export const ACTION_EVENTS = ["pointerdown", "keydown"] as const;
export const LISTEN_BEFORE_THE_PAGE = { capture: true };

export function refreshDelay(quietForMs: number): number {
  if (quietForMs >= IDLE_AFTER_MS) return IDLE_DELAY_MS;
  if (quietForMs >= QUIET_AFTER_MS) return QUIET_DELAY_MS;
  return BUSY_DELAY_MS;
}

export interface Pace {
  settleMs: number;
  delayWithPushMs: number | null;
  delayWithoutPush: (quietForMs: number) => number;
}

const LIST_PACE: Pace = { settleMs: TICK_SETTLE_MS, delayWithPushMs: CONNECTED_DELAY_MS, delayWithoutPush: refreshDelay };
export const OVERVIEW_PACE: Pace = {
  settleMs: SECOND_MS,
  delayWithPushMs: CONNECTED_DELAY_MS,
  delayWithoutPush: () => MINUTE_MS,
};

export interface LiveRefreshOptions {
  shows?: (change: LiveChange) => boolean;
  pace?: Pace;
}

export const STRUCTURE_ONLY: LiveRefreshOptions = {
  shows: ({ kind }) => kind !== "task",
  pace: { ...OVERVIEW_PACE, delayWithPushMs: null },
};

interface Page {
  window: EventTarget;
  document: EventTarget & { readonly hidden: boolean };
  feed: LiveFeed;
}

export function startLiveRefresh(
  refetch: (signal: AbortSignal) => Promise<Refetched>,
  { window, document, feed }: Page,
  { shows = () => true, pace = LIST_PACE }: LiveRefreshOptions = {},
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settling: ReturnType<typeof setTimeout> | undefined;
  let askAgain = false;
  let missed = false;
  let delay = BUSY_DELAY_MS;
  let quietSince = Date.now();
  let touchedAt = Date.now();
  let asleep = false;
  let ended = false;
  let underWay: { request: AbortController; startedAt: number } | undefined;

  function nextDelay() {
    if (!feed.isConnected()) return pace.delayWithoutPush(Date.now() - quietSince);
    return missed ? BUSY_DELAY_MS : pace.delayWithPushMs;
  }

  function schedule() {
    clearTimeout(timer);
    if (ended || document.hidden) return;
    asleep = Date.now() - touchedAt >= STOP_AFTER_MS;
    if (asleep) return;
    const next = nextDelay();
    if (next === null) return;
    delay = next;
    timer = setTimeout(() => void fetchNow(), delay);
  }

  async function fetchNow() {
    if (underWay) return;
    clearTimeout(timer);
    forgetTicks();
    const request = new AbortController();
    underWay = { request, startedAt: Date.now() };
    const answer = await refetch(request.signal).catch(() => "missed" as const);
    if (request.signal.aborted) return;
    underWay = undefined;
    ended = answer === "ended";
    missed = answer === "missed";
    if (answer === true) quietSince = Date.now();
    if (askAgain) askSoon();
    schedule();
  }

  function forgetTicks() {
    clearTimeout(settling);
    settling = undefined;
    askAgain = false;
  }

  function askSoon() {
    if (ended || document.hidden) return;
    askAgain = underWay !== undefined;
    if (askAgain || settling !== undefined) return;
    settling = setTimeout(() => void fetchNow(), pace.settleMs);
  }

  function onPush(signal: LiveSignal) {
    if (signal === "connected") askSoon();
    else if (signal !== "disconnected") {
      if (shows(signal)) askSoon();
      return;
    }
    if (!underWay) schedule();
  }

  function giveUpRequest() {
    underWay?.request.abort();
    underWay = undefined;
  }

  function onReturn() {
    if (document.hidden) {
      clearTimeout(timer);
      forgetTicks();
      return;
    }
    quietSince = Date.now();
    touchedAt = Date.now();
    ended = false;
    if (underWay && Date.now() - underWay.startedAt >= RECENT_REQUEST_MS) giveUpRequest();
    void fetchNow();
  }

  function onAction() {
    quietSince = Date.now();
    touchedAt = Date.now();
    if (ended) return;
    if (asleep) void fetchNow();
    else if (!underWay && !feed.isConnected() && delay > BUSY_DELAY_MS) schedule();
  }

  document.addEventListener("visibilitychange", onReturn);
  for (const name of RETURN_EVENTS) window.addEventListener(name, onReturn);
  for (const name of ACTION_EVENTS) window.addEventListener(name, onAction, LISTEN_BEFORE_THE_PAGE);
  const stopListening = feed.listen(onPush);
  if (feed.isConnected()) askSoon();
  schedule();

  return () => {
    stopListening();
    giveUpRequest();
    forgetTicks();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onReturn);
    for (const name of RETURN_EVENTS) window.removeEventListener(name, onReturn);
    for (const name of ACTION_EVENTS) window.removeEventListener(name, onAction, LISTEN_BEFORE_THE_PAGE);
  };
}
