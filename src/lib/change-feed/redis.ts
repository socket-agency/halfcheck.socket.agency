import { Redis } from "@upstash/redis";
import type { Change, ChangeFeed } from "./types";

const PUBLISH_TIMEOUT_MS = 2000;
const SUBSCRIBE_TIMEOUT_MS = 5000;

const channelOf = (agencyId: string) => `changes:${agencyId}`;

export function createRedisFeed(store: { url: string; token: string }): ChangeFeed {
  const redis = new Redis({ ...store, retry: false, signal: () => AbortSignal.timeout(PUBLISH_TIMEOUT_MS) });

  return {
    async publish(agencyId, change) {
      await redis.publish(channelOf(agencyId), change);
    },
    subscribe(agencyId, onChange) {
      return new Promise((resolve, reject) => {
        const subscriber = redis.subscribe<Change>(channelOf(agencyId));
        const stop = () => void subscriber.unsubscribe();
        const giveUp = (reason: Error) => {
          clearTimeout(deadline);
          stop();
          reject(reason);
        };
        const deadline = setTimeout(() => giveUp(new Error("The change feed did not answer")), SUBSCRIBE_TIMEOUT_MS);
        let subscribed = false;
        subscriber.on("subscribe", () => {
          subscribed = true;
          clearTimeout(deadline);
          resolve(stop);
        });
        subscriber.on("error", (reason) => {
          if (!subscribed) giveUp(reason);
        });
        subscriber.on("message", ({ message }) => onChange(message));
      });
    },
  };
}
