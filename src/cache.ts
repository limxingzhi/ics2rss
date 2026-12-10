import type { Feed } from "./feeds";
import type { CalendarFeed, RssItem } from "./ical";

export type FeedSnapshot = {
  feed: Feed;
  title?: string;
  items: RssItem[];
  fetchedAt: number;
  error?: string;
};

type Entry = FeedSnapshot & { expiresAt: number };

export type Loader = (feed: Feed) => Promise<CalendarFeed>;

function cacheKey(feed: Feed): string {
  return `${feed.id}\u0000${feed.url}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class FeedCache {
  private entries = new Map<string, Entry>();
  private inflight = new Map<string, Promise<Entry>>();

  constructor(
    private readonly loader: Loader,
    private readonly ttlMs: number,
    private readonly failureTtlMs = 30_000,
  ) {}

  async get(feed: Feed): Promise<FeedSnapshot> {
    const key = cacheKey(feed);
    const cached = this.entries.get(key);
    if (cached && !this.isExpired(cached)) {
      return { ...cached, feed };
    }

    const running = this.inflight.get(key);
    if (running) {
      return { ...(await running), feed };
    }

    const request = this.load(feed, key, cached).finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, request);
    return { ...(await request), feed };
  }

  peek(feeds: Feed[]): FeedSnapshot[] {
    const current = new Set(feeds.map(cacheKey));
    for (const key of this.entries.keys()) {
      if (!current.has(key)) this.entries.delete(key);
    }
    return feeds.flatMap((feed) => {
      const entry = this.entries.get(cacheKey(feed));
      return entry ? [{ ...entry, feed }] : [];
    });
  }

  private isExpired(entry: Entry): boolean {
    return this.ttlMs <= 0 || Date.now() >= entry.expiresAt;
  }

  private async load(
    feed: Feed,
    key: string,
    cached: Entry | undefined,
  ): Promise<Entry> {
    try {
      const { title, items } = await this.loader(feed);
      const entry: Entry = {
        feed,
        title,
        items,
        fetchedAt: Date.now(),
        expiresAt: Date.now() + this.ttlMs,
      };
      this.entries.set(key, entry);
      return entry;
    } catch (error) {
      const errorMessage = messageOf(error);
      const retryTtl = Math.max(0, Math.min(this.failureTtlMs, this.ttlMs));
      const entry: Entry = {
        feed,
        title: cached?.title,
        items: cached?.items ?? [],
        fetchedAt: cached?.fetchedAt ?? Date.now(),
        error: errorMessage,
        expiresAt: Date.now() + retryTtl,
      };
      this.entries.set(key, entry);
      return entry;
    }
  }
}
