import { FeedCache, type FeedSnapshot } from "./cache";
import type { Config } from "./config";
import { readFeedsFile, type Feed } from "./feeds";
import { fetchFeed } from "./fetch";
import { filterUpcoming, type RssItem } from "./ical";
import { renderJson } from "./json";
import { error as logError, log, warn } from "./log";
import { renderRss, type RenderOptions } from "./rss";

export type AppDeps = {
  fetchImpl?: typeof fetch;
  now?: () => Date;
};

export type App = {
  fetch: (request: Request) => Promise<Response>;
  cache: FeedCache;
  config: Config;
};

const TEXT_HEADERS = { "content-type": "text/plain; charset=utf-8" };

function textResponse(
  body: string,
  status: number,
  headers: Record<string, string> = TEXT_HEADERS,
): Response {
  return new Response(body, { status, headers });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const PAST_HIDE_VALUES = new Set(["hide", "hidden", "0", "false", "no", "off"]);
const PAST_SHOW_VALUES = new Set(["show", "visible", "1", "true", "yes", "on"]);

function parsePastFilter(url: URL): boolean | undefined {
  const raw = url.searchParams.get("past")?.trim().toLowerCase();
  if (!raw) return undefined;
  if (PAST_SHOW_VALUES.has(raw)) return true;
  if (PAST_HIDE_VALUES.has(raw)) return false;
  throw new Error(
    `Invalid past filter ${JSON.stringify(raw)}. Use "past=hide" or "past=show".`,
  );
}

export function createApp(config: Config, deps: AppDeps = {}): App {
  const now = deps.now ?? (() => new Date());
  const cache = new FeedCache(
    (feed) =>
      fetchFeed(feed, {
        timeoutMs: config.fetchTimeoutMs,
        pastDays: config.windowPastDays,
        futureDays: config.windowFutureDays,
        now: now(),
        fetchImpl: deps.fetchImpl,
      }),
    config.cacheTtlMs,
  );

  async function loadFeeds(): Promise<Feed[]> {
    return readFeedsFile(config.feedsFile);
  }

  type BuiltFeed =
    | { ok: true; render: RenderOptions; errors: string[] }
    | { ok: false; response: Response };

  async function buildFeed(url: URL): Promise<BuiltFeed> {
    let feeds: Feed[];
    try {
      feeds = await loadFeeds();
    } catch (error) {
      return { ok: false, response: textResponse(errorMessage(error), 500) };
    }

    let showPast: boolean;
    try {
      showPast = parsePastFilter(url) ?? config.showPast;
    } catch (error) {
      return {
        ok: false,
        response: textResponse(`${errorMessage(error)}\n`, 400),
      };
    }

    const requested = url.searchParams.get("feed")?.trim();
    let selected = feeds;
    if (requested) {
      const byId = feeds.filter((feed) => feed.id === requested);
      selected =
        byId.length > 0
          ? byId
          : feeds.filter(
              (feed) => feed.name.toLowerCase() === requested.toLowerCase(),
            );
      if (selected.length === 0) {
        const known = feeds.map((feed) => feed.id).join(", ");
        return {
          ok: false,
          response: textResponse(
            `Unknown feed "${requested}". Available feeds: ${known}\n`,
            404,
          ),
        };
      }
    }

    const snapshots = await Promise.all(selected.map((feed) => cache.get(feed)));
    const errors: string[] = [];
    for (const snapshot of snapshots) {
      if (snapshot.error) {
        const message = `${snapshot.feed.name} (${snapshot.feed.url}): ${snapshot.error}`;
        warn(`ics2rss: ${message}`);
        errors.push(message);
      }
    }

    const collected = snapshots.flatMap((snapshot) => snapshot.items);
    const visible = showPast ? collected : filterUpcoming(collected, now());
    const items: RssItem[] = visible
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .slice(0, config.maxItems);

    const lastBuildDate = new Date(
      Math.max(now().getTime(), ...snapshots.map((s) => s.fetchedAt)),
    );
    const single =
      requested && selected.length === 1 ? selected[0] : undefined;
    const singleTitle = single ? snapshots[0]?.title || single.name : undefined;

    return {
      ok: true,
      errors,
      render: {
        channel: {
          title: single ? `${config.title}: ${single.name}` : config.title,
          link: config.link,
          description:
            single && singleTitle ? singleTitle : config.description,
          selfUrl: url.toString(),
        },
        items,
        lastBuildDate,
      },
    };
  }

  async function serveFeed(url: URL, format: "rss" | "json"): Promise<Response> {
    const built = await buildFeed(url);
    if (!built.ok) return built.response;

    const body =
      format === "json"
        ? `${JSON.stringify(
            renderJson({ ...built.render, errors: built.errors }),
            null,
            2,
          )}\n`
        : renderRss(built.render);

    return new Response(body, {
      headers: {
        "content-type":
          format === "json"
            ? "application/json; charset=utf-8"
            : "application/rss+xml; charset=utf-8",
        "cache-control":
          config.cacheTtlMs > 0
            ? `public, max-age=${Math.floor(config.cacheTtlMs / 1000)}`
            : "no-store",
      },
    });
  }

  async function serveHealth(): Promise<Response> {
    let feeds: Feed[];
    try {
      feeds = await loadFeeds();
    } catch (error) {
      return Response.json(
        { status: "error", error: errorMessage(error) },
        { status: 500 },
      );
    }

    const snapshots = cache.peek(feeds);
    const byId = new Map<string, FeedSnapshot>(
      snapshots.map((snapshot) => [snapshot.feed.id, snapshot]),
    );
    const feedStatus = feeds.map((feed) => {
      const snapshot = byId.get(feed.id);
      return {
        id: feed.id,
        name: feed.name,
        url: feed.url,
        items: snapshot?.items.length ?? 0,
        fetchedAt: snapshot ? new Date(snapshot.fetchedAt).toISOString() : null,
        error: snapshot?.error ?? null,
      };
    });

    return Response.json({
      status: feedStatus.some((feed) => feed.error) ? "degraded" : "ok",
      feeds: feedStatus,
    });
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const method = request.method;
    if (method !== "GET" && method !== "HEAD") {
      return new Response("Method Not Allowed\n", {
        status: 405,
        headers: { ...TEXT_HEADERS, allow: "GET, HEAD" },
      });
    }

    log(`ics2rss: ${method} ${url.pathname}${url.search}`);

    try {
      let response: Response;
      if (url.pathname === "/rss") {
        response = await serveFeed(url, "rss");
      } else if (url.pathname === "/json") {
        response = await serveFeed(url, "json");
      } else if (url.pathname === "/health") {
        response = await serveHealth();
      } else if (url.pathname === "/") {
        response = textResponse(
          [
            "ics2rss",
            "",
            "GET /rss            combined RSS feed of all configured ICS feeds",
            "GET /rss?feed=<id>  RSS feed for a single configured feed",
            "GET /json           same feed as JSON (?feed= and ?past= also supported)",
            "GET /rss?past=show  include events that have already ended",
            "GET /health         per-feed status of the cache",
            "",
          ].join("\n"),
          200,
        );
      } else {
        response = textResponse("Not Found\n", 404);
      }

      if (method === "HEAD") {
        return new Response(null, {
          status: response.status,
          headers: response.headers,
        });
      }
      return response;
    } catch (error) {
      logError(`ics2rss: unhandled request error: ${errorMessage(error)}`);
      return textResponse("Internal Server Error\n", 500);
    }
  }

  return { fetch: handle, cache, config };
}
