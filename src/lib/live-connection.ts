import type { LiveFeed } from "@/lib/live-feed";
import { ACTION_EVENTS, LISTEN_BEFORE_THE_PAGE, STOP_AFTER_MS } from "@/lib/live-refresh";

export const RETRY_REFUSED_MS = 60_000;
const CLOSED_BY_THE_BROWSER = 2;

type Source = EventTarget & Pick<EventSource, "close" | "readyState">;

interface Page {
  window: EventTarget;
  document: EventTarget & { readonly hidden: boolean };
  feed: LiveFeed;
}

export function startLiveConnection(
  url: string,
  { window, document, feed }: Page,
  connect: (url: string) => Source = (address) => new EventSource(address),
): () => void {
  let source: Source | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let sleep: ReturnType<typeof setTimeout> | undefined;
  let touchedAt = Date.now();
  let asleep = false;

  function open() {
    if (source || document.hidden) return;
    clearTimeout(retry);
    asleep = false;
    const opened = connect(url);
    source = opened;
    opened.addEventListener("open", () => feed.connected());
    opened.addEventListener("changed", (event) => {
      const { projectId } = JSON.parse((event as MessageEvent<string>).data) as { projectId: string | null };
      feed.changed(projectId);
    });
    opened.addEventListener("error", () => {
      feed.disconnected();
      if (source !== opened || opened.readyState !== CLOSED_BY_THE_BROWSER) return;
      source = undefined;
      retry = setTimeout(open, RETRY_REFUSED_MS);
    });
    sleepWhenUntouched();
  }

  function close() {
    source?.close();
    source = undefined;
    clearTimeout(retry);
    clearTimeout(sleep);
    feed.disconnected();
  }

  function sleepWhenUntouched() {
    clearTimeout(sleep);
    const left = touchedAt + STOP_AFTER_MS - Date.now();
    if (left > 0) {
      sleep = setTimeout(sleepWhenUntouched, left);
      return;
    }
    close();
    asleep = true;
  }

  function onVisibility() {
    if (document.hidden) close();
    else onReturn();
  }

  function onReturn() {
    touchedAt = Date.now();
    open();
  }

  function onOnline() {
    close();
    onReturn();
  }

  function onAction() {
    touchedAt = Date.now();
    if (asleep) open();
  }

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("focus", onReturn);
  window.addEventListener("online", onOnline);
  for (const name of ACTION_EVENTS) window.addEventListener(name, onAction, LISTEN_BEFORE_THE_PAGE);
  open();

  return () => {
    close();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("focus", onReturn);
    window.removeEventListener("online", onOnline);
    for (const name of ACTION_EVENTS) window.removeEventListener(name, onAction, LISTEN_BEFORE_THE_PAGE);
  };
}
