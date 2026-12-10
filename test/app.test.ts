import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp, type App } from "../src/app";
import { loadConfig } from "../src/config";

const fixture = readFileSync(
  join(import.meta.dir, "fixtures", "basic.ics"),
  "utf8",
);

const namedCalendar = `BEGIN:VCALENDAR
VERSION:2.0
X-WR-CALNAME:Team <Calendar>
BEGIN:VEVENT
UID:named@example.com
DTSTAMP:20240101T000000Z
DTSTART:20241205T090000Z
DTEND:20241205T100000Z
SUMMARY:Named event
END:VEVENT
END:VCALENDAR`;

let upstream: ReturnType<typeof Bun.serve>;
let dir: string;
let app: App;

beforeAll(async () => {
  upstream = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/work.ics") {
        return new Response(fixture, {
          headers: { "content-type": "text/calendar" },
        });
      }
      if (path === "/named.ics") {
        return new Response(namedCalendar, {
          headers: { "content-type": "text/calendar" },
        });
      }
      if (path === "/broken.ics") {
        return new Response("nope", { status: 500 });
      }
      return new Response("missing", { status: 404 });
    },
  });

  const base = `http://127.0.0.1:${upstream.port}`;
  dir = await mkdtemp(join(tmpdir(), "ics2rss-test-"));
  const feedsFile = join(dir, "feeds.txt");
  await writeFile(
    feedsFile,
    `Work|${base}/work.ics\nNamed|${base}/named.ics\nBroken|${base}/broken.ics\n`,
  );

  const config = loadConfig({
    FEEDS_FILE: feedsFile,
    CACHE_TTL_SECONDS: "60",
    MAX_ITEMS: "3",
    FEED_TITLE: "Test feeds",
    FEED_LINK: "http://localhost:3000/",
  });
  app = createApp(config, {
    now: () => new Date("2024-12-02T12:00:00Z"),
  });
});

afterAll(async () => {
  upstream.stop(true);
  await rm(dir, { recursive: true, force: true });
});

function countItems(xml: string): number {
  return xml.match(/<item>/g)?.length ?? 0;
}

describe("app", () => {
  test("serves a combined RSS feed, tolerating a failing feed", async () => {
    const response = await app.fetch(new Request("http://test/rss"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "application/rss+xml; charset=utf-8",
    );
    const xml = await response.text();
    expect(xml).toContain("<title>Test feeds</title>");
    expect(xml).toContain("Weekly review");
    expect(xml).not.toContain("Daily standup &amp; sync");
    expect(countItems(xml)).toBe(3);
    expect(xml).not.toContain("Broken");
  });

  test("filters by feed id", async () => {
    const response = await app.fetch(
      new Request("http://test/rss?feed=work"),
    );

    expect(response.status).toBe(200);
    const xml = await response.text();
    expect(xml).toContain("<title>Test feeds: Work</title>");
    expect(xml).toContain("<description>Work</description>");
    expect(countItems(xml)).toBe(3);
  });

  test("hides past items by default and with ?past=hide", async () => {
    const response = await app.fetch(
      new Request("http://test/json?past=hide"),
    );

    expect(response.status).toBe(200);
    const feed = (await response.json()) as {
      items: Array<{ title: string }>;
    };
    const titles = feed.items.map((item) => item.title);

    expect(titles).not.toContain("Daily standup & sync");
    expect(titles).toEqual(["Weekly review", "Named event", "Weekly review"]);
  });

  test("includes past items with ?past=show", async () => {
    const response = await app.fetch(
      new Request("http://test/rss?past=show"),
    );

    expect(response.status).toBe(200);
    const xml = await response.text();
    expect(xml).toContain("Daily standup &amp; sync");
  });

  test("includes past items when SHOW_PAST is set", async () => {
    const showApp = createApp(
      loadConfig({
        FEEDS_FILE: join(dir, "feeds.txt"),
        CACHE_TTL_SECONDS: "0",
        SHOW_PAST: "1",
      }),
      { now: () => new Date("2024-12-02T12:00:00Z") },
    );
    const response = await showApp.fetch(
      new Request("http://test/rss?feed=work"),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Daily standup &amp; sync");
  });

  test("rejects an unknown past filter", async () => {
    const response = await app.fetch(
      new Request("http://test/rss?past=maybe"),
    );

    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Use "past=hide"');
  });

  test("serves the same feed as JSON for the TRMNL plugin", async () => {
    const response = await app.fetch(
      new Request("http://test/json?feed=work"),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "application/json; charset=utf-8",
    );
    const feed = (await response.json()) as {
      status: string;
      title: string;
      description: string;
      items: Array<{ title: string; pubDate: string; preview_url: string }>;
    };

    expect(feed.status).toBe("success");
    expect(feed.title).toBe("Test feeds: Work");
    expect(feed.description).toBe("Work");
    expect(feed.items).toHaveLength(3);
    expect(feed.items.map((item) => item.title)).toContain("Weekly review");
    expect(feed.items[0]?.pubDate).toMatch(/GMT$/);
    expect(feed.items[0]?.preview_url).toBe("");
  });

  test("returns 404 for an unknown feed filter", async () => {
    const response = await app.fetch(
      new Request("http://test/rss?feed=nope"),
    );

    expect(response.status).toBe(404);
    expect(await response.text()).toContain(
      "Available feeds: work, named, broken",
    );
  });

  test("uses the calendar name as the channel description", async () => {
    const response = await app.fetch(
      new Request("http://test/json?feed=named"),
    );

    expect(response.status).toBe(200);
    const feed = (await response.json()) as {
      title: string;
      description: string;
      items: Array<{ title: string }>;
    };

    expect(feed.title).toBe("Test feeds: Named");
    expect(feed.description).toBe("Team <Calendar>");
    expect(feed.items.map((item) => item.title)).toEqual(["Named event"]);
  });

  test("reports per-feed health", async () => {
    await app.fetch(new Request("http://test/rss"));
    const response = await app.fetch(new Request("http://test/health"));
    const health = (await response.json()) as {
      status: string;
      feeds: Array<{
        id: string;
        items: number;
        fetchedAt: string | null;
        error: string | null;
      }>;
    };

    expect(response.status).toBe(200);
    expect(health.status).toBe("degraded");
    expect(health.feeds).toHaveLength(3);

    const work = health.feeds.find((feed) => feed.id === "work");
    expect(work?.items).toBe(6);
    expect(work?.fetchedAt).not.toBeNull();
    expect(work?.error).toBeNull();

    const broken = health.feeds.find((feed) => feed.id === "broken");
    expect(broken?.items).toBe(0);
    expect(broken?.error).toContain("500");
  });

  test("serves a usage page and rejects unknown routes and methods", async () => {
    const index = await app.fetch(new Request("http://test/"));
    expect(index.status).toBe(200);
    expect(await index.text()).toContain("GET /rss");

    const missing = await app.fetch(new Request("http://test/nope"));
    expect(missing.status).toBe(404);

    const post = await app.fetch(
      new Request("http://test/rss", { method: "POST" }),
    );
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET, HEAD");

    const head = await app.fetch(
      new Request("http://test/rss", { method: "HEAD" }),
    );
    expect(head.status).toBe(200);
    expect(head.body).toBeNull();
  });
});
