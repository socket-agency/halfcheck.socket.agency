import { Redis } from "@upstash/redis";
import type { Change, ChangeFeed } from "./types";

const PUBLISH_TIMEOUT_MS = 2000;
const SUBSCRIBE_TIMEOUT_MS = 5000;
const DATA_PREFIX = "data: ";

interface Store {
  url: string;
  token: string;
}

const channelOf = (agencyId: string) => `changes:${agencyId}`;

async function requestSubscription({ url, token }: Store, channel: string, signal: AbortSignal) {
  const response = await fetch(`${url.replace(/\/$/, "")}/subscribe/${channel}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "Upstash-Encoding": "base64",
      Accept: "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
    body: "[]",
    cache: "no-store",
    keepalive: true,
    signal,
  });
  if (!response.ok || !response.body) {
    throw new Error(`The change feed answered ${response.status}: ${await response.text()}`);
  }
  return response.body;
}

async function readData(body: ReadableStream<Uint8Array>, onData: (data: string) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let unfinishedLine = "";
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    const lines = (unfinishedLine + decoder.decode(part.value, { stream: true })).split("\n");
    unfinishedLine = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith(DATA_PREFIX)) onData(line.slice(DATA_PREFIX.length));
    }
  }
}

function parseData(data: string) {
  const [type, channel] = data.split(",", 2);
  return { type, payload: data.slice(`${type},${channel},`.length) };
}

function readChange(payload: string): Change | undefined {
  try {
    return JSON.parse(payload) as Change;
  } catch {
    return undefined;
  }
}

export function createRedisFeed(store: Store): ChangeFeed {
  const redis = new Redis({ ...store, retry: false, signal: () => AbortSignal.timeout(PUBLISH_TIMEOUT_MS) });

  return {
    async publish(agencyId, change) {
      await redis.publish(channelOf(agencyId), change);
    },
    subscribe(agencyId, onChange, onLost) {
      return new Promise((resolve, reject) => {
        const connection = new AbortController();
        const stop = () => connection.abort();
        let subscribed = false;
        const lose = (reason: Error) => {
          if (connection.signal.aborted) return;
          clearTimeout(deadline);
          stop();
          if (subscribed) onLost(reason);
          else reject(reason);
        };
        const deadline = setTimeout(() => lose(new Error("The change feed did not answer")), SUBSCRIBE_TIMEOUT_MS);
        const receive = (data: string) => {
          if (connection.signal.aborted) return;
          const { type, payload } = parseData(data);
          const change = type === "message" ? readChange(payload) : undefined;
          if (change) onChange(change);
          if (type !== "subscribe") return;
          subscribed = true;
          clearTimeout(deadline);
          resolve(stop);
        };
        requestSubscription(store, channelOf(agencyId), connection.signal)
          .then((body) => readData(body, receive))
          .then(() => lose(new Error("The change feed closed the connection")), lose);
      });
    },
  };
}
