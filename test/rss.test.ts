import { describe, expect, test } from "bun:test";
import { renderRss } from "../src/rss";
import type { RssItem } from "../src/ical";

const item: RssItem = {
  title: "Standup & <sync>",
  link: "https://example.com/e?a=1&b=2",
  description: "<p>Agenda: blockers &amp; status</p>",
  guid: "work:uid-1:2024-12-02T09:00:00.000Z",
  date: new Date("2024-12-02T09:00:00Z"),
  end: new Date("2024-12-02T09:15:00Z"),
  categories: ["Work & Team"],
};

describe("renderRss", () => {
  test("renders a valid RSS 2.0 document with escaped values", () => {
    const xml = renderRss({
      channel: {
        title: "Calendar feeds",
        link: "http://localhost:3000/",
        description: "Upcoming events",
        selfUrl: "http://localhost:3000/rss?feed=work",
      },
      items: [item],
      lastBuildDate: new Date("2024-12-02T12:00:00Z"),
    });

    expect(xml).toStartWith('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain("<title>Calendar feeds</title>");
    expect(xml).toContain(
      '<atom:link href="http://localhost:3000/rss?feed=work" rel="self" type="application/rss+xml"/>',
    );
    expect(xml).toContain("<title>Standup &amp; &lt;sync&gt;</title>");
    expect(xml).toContain(
      "<link>https://example.com/e?a=1&amp;b=2</link>",
    );
    expect(xml).toContain(
      '<guid isPermaLink="false">work:uid-1:2024-12-02T09:00:00.000Z</guid>',
    );
    expect(xml).toContain(
      "<pubDate>Mon, 02 Dec 2024 09:00:00 GMT</pubDate>",
    );
    expect(xml).toContain(
      "<description>&lt;p&gt;Agenda: blockers &amp;amp; status&lt;/p&gt;</description>",
    );
    expect(xml).toContain("<category>Work &amp; Team</category>");
    expect(xml).toContain(
      "<lastBuildDate>Mon, 02 Dec 2024 12:00:00 GMT</lastBuildDate>",
    );
  });

  test("renders an empty channel without items", () => {
    const xml = renderRss({
      channel: {
        title: "Empty",
        link: "http://localhost:3000/",
        description: "No events",
      },
      items: [],
    });

    expect(xml).toContain("<channel>");
    expect(xml).not.toContain("<item>");
    expect(xml).not.toContain("<atom:link");
  });
});
