/** The latest value of a 30 Hz event and who wants it, without re-rendering React: meters, canvases
    and tiles subscribe and draw themselves. */
export type Feed<T> = {
  latest: T | null;
  push(value: T): void;
  subscribe(fn: (value: T) => void): () => void;
};

export function createFeed<T>(): Feed<T> {
  const listeners = new Set<(value: T) => void>();
  const feed: Feed<T> = {
    latest: null,
    push(value) {
      feed.latest = value;
      listeners.forEach((fn) => fn(value));
    },
    subscribe(fn) {
      listeners.add(fn);
      if (feed.latest !== null) fn(feed.latest);
      return () => listeners.delete(fn);
    },
  };
  return feed;
}
