const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

export const BUSY_DELAY_MS = 5 * SECOND_MS;
export const QUIET_DELAY_MS = 15 * SECOND_MS;
export const IDLE_DELAY_MS = 30 * SECOND_MS;
export const QUIET_AFTER_MS = MINUTE_MS;
export const IDLE_AFTER_MS = 5 * MINUTE_MS;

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

export function startLiveRefresh(refetch: () => Promise<boolean>, { window, document }: Page): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = BUSY_DELAY_MS;
  let quietSince = Date.now();
  let fetching = false;
  let stopped = false;

  function schedule() {
    clearTimeout(timer);
    if (stopped || document.hidden) return;
    delay = refreshDelay(Date.now() - quietSince);
    timer = setTimeout(() => void fetchNow(), delay);
  }

  async function fetchNow() {
    if (fetching) return;
    clearTimeout(timer);
    fetching = true;
    const changed = await refetch().catch(() => false);
    fetching = false;
    if (changed) quietSince = Date.now();
    schedule();
  }

  function onReturn() {
    if (document.hidden) {
      clearTimeout(timer);
      return;
    }
    quietSince = Date.now();
    void fetchNow();
  }

  function onAction() {
    quietSince = Date.now();
    if (!fetching && delay > BUSY_DELAY_MS) schedule();
  }

  document.addEventListener("visibilitychange", onReturn);
  for (const name of RETURN_EVENTS) window.addEventListener(name, onReturn);
  for (const name of ACTION_EVENTS) window.addEventListener(name, onAction, LISTEN_BEFORE_THE_PAGE);
  schedule();

  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onReturn);
    for (const name of RETURN_EVENTS) window.removeEventListener(name, onReturn);
    for (const name of ACTION_EVENTS) window.removeEventListener(name, onAction, LISTEN_BEFORE_THE_PAGE);
  };
}
