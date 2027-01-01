import type { Change } from "@/lib/change-feed";

const SECOND_MS = 1000;

export const HEARTBEAT_MS = 20 * SECOND_MS;
export const STREAM_LIFETIME_MS = 240 * SECOND_MS;
const RECONNECT_MS = SECOND_MS;

interface Viewer {
  userId: string;
  seesProject: (projectId: string) => boolean;
}

export function changeStream(viewer: Viewer, { signal, onClose }: { signal: AbortSignal; onClose: () => void }) {
  const encoder = new TextEncoder();
  let output: ReadableStreamDefaultController<Uint8Array> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let lifetime: ReturnType<typeof setTimeout> | undefined;

  const send = (text: string) => output?.enqueue(encoder.encode(text));

  function release() {
    if (!output) return;
    output = undefined;
    clearInterval(heartbeat);
    clearTimeout(lifetime);
    signal.removeEventListener("abort", end);
    onClose();
  }

  function end() {
    const ending = output;
    release();
    ending?.close();
  }

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      output = controller;
      signal.addEventListener("abort", end);
      heartbeat = setInterval(() => send("event: ping\ndata: {}\n\n"), HEARTBEAT_MS);
      lifetime = setTimeout(end, STREAM_LIFETIME_MS);
      send(`retry: ${RECONNECT_MS}\n\n`);
      if (signal.aborted) end();
    },
    cancel: release,
  });

  function receive({ kind, projectId, userId }: Change) {
    if (userId === viewer.userId) return end();
    const concernsEveryone = projectId === null && userId === null;
    if (concernsEveryone || (projectId !== null && viewer.seesProject(projectId))) {
      send(`event: changed\ndata: ${JSON.stringify({ kind, projectId })}\n\n`);
    }
  }

  return { body, receive, end };
}
