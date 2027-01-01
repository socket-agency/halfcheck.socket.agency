const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

export const BUSY_DELAY_MS = 5 * SECOND_MS;
export const QUIET_DELAY_MS = 15 * SECOND_MS;
export const IDLE_DELAY_MS = 30 * SECOND_MS;
export const QUIET_AFTER_MS = MINUTE_MS;
export const IDLE_AFTER_MS = 5 * MINUTE_MS;
export const STOP_AFTER_MS = 30 * MINUTE_MS;
const RECENT_REQUEST_MS = SECOND_MS;

export type Refetched = boolean | "ended";

const RETURN_EVENTS = ["focus", "online"] as const;
const ACTION_EVENTS = ["pointerdown", "keydown"] as const;
const LISTEN_BEFORE_THE_PAGE = { capture: true };

export function refreshDelay(quietForMs: number): number {
  if (quietForMs >= IDLE_AFTER_MS) return IDLE_DELAY_MS;
  if (quietForMs >= QUIET_AFTER_MS) return QUIET_DELAY_MS;
  return BUSY_DELAY_MS;
}

interface Page {
  window: EventTarget;
  document: EventTarget & { readonly hidden: boolean };
}

export function startLiveRefresh(refetch: (signal: AbortSignal) => Promise<Refetched>, { window, document }: Page): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = BUSY_DELAY_MS;
  let quietSince = Date.now();
  let touchedAt = Date.now();
  let asleep = false;
  let ended = false;
  let underWay: { request: AbortController; startedAt: number } | undefined;

  function schedule() {
    clearTimeout(timer);
    if (ended || document.hidden) return;
    asleep = Date.now() - touchedAt >= STOP_AFTER_MS;
    if (asleep) return;
    delay = refreshDelay(Date.now() - quietSince);
    timer = setTimeout(() => void fetchNow(), delay);
  }

  async function fetchNow() {
    if (underWay) return;
    clearTimeout(timer);
    const request = new AbortController();
    underWay = { request, startedAt: Date.now() };
    const answer = await refetch(request.signal).catch(() => false);
    if (request.signal.aborted) return;
    underWay = undefined;
    ended = answer === "ended";
    if (answer === true) quietSince = Date.now();
    schedule();
  }

  function giveUpRequest() {
    underWay?.request.abort();
    underWay = undefined;
  }

  function onReturn() {
    if (document.hidden) {
      clearTimeout(timer);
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
    else if (!underWay && delay > BUSY_DELAY_MS) schedule();
  }

  document.addEventListener("visibilitychange", onReturn);
  for (const name of RETURN_EVENTS) window.addEventListener(name, onReturn);
  for (const name of ACTION_EVENTS) window.addEventListener(name, onAction, LISTEN_BEFORE_THE_PAGE);
  schedule();

  return () => {
    giveUpRequest();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onReturn);
    for (const name of RETURN_EVENTS) window.removeEventListener(name, onReturn);
    for (const name of ACTION_EVENTS) window.removeEventListener(name, onAction, LISTEN_BEFORE_THE_PAGE);
  };
}
