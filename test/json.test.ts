import { describe, expect, test } from "bun:test";
import type { RssItem } from "../src/ical";
import { renderJson } from "../src/json";

const item: RssItem = {
  title: "Standup & <sync>",
  link: "https://example.com/e?a=1&b=2",
  description: "<p><strong>When:</strong> Mon, Dec 2, 2024</p>",
  guid: "work:uid-1:2024-12-02T09:00:00.000Z",
  date: new Date("2024-12-02T09:00:00Z"),
  end: new Date("2024-12-02T09:15:00Z"),
  categories: ["Work"],
};

const channel = {
  title: "Calendar feeds",
  link: "http://localhost:3000/",
  description: "Upcoming events",
  selfUrl: "http://localhost:3000/json",
};

describe("renderJson", () => {
  test("renders the fields the TRMNL Advanced RSS plugin expects", () => {
    const feed = renderJson({
      channel,
      items: [item],
      lastBuildDate: new Date("2024-12-02T12:00:00Z"),
    });

    expect(feed.status).toBe("success");
    expect(feed.message).toBe("");
    expect(feed.title).toBe("Calendar feeds");
    expect(feed.description).toBe("Upcoming events");
    expect(feed.items).toHaveLength(1);

    const entry = feed.items[0]!;
    expect(entry.title).toBe("Standup & <sync>");
    expect(entry.link).toBe("https://example.com/e?a=1&b=2");
    expect(entry.guid).toBe("work:uid-1:2024-12-02T09:00:00.000Z");
    expect(entry.guid_isPermaLink).toBe("false");
    expect(entry.pubDate).toBe("Mon, 02 Dec 2024 09:00:00 GMT");
    expect(entry.description).toContain("<strong>When:</strong>");
    expect(entry.content).toBe(entry.description);
    expect(entry.content_encoded).toBe(entry.description);
    expect(entry.preview_url).toBe("");
  });

  test("omits the link when an item has none", () => {
    const feed = renderJson({
      channel,
      items: [{ ...item, link: undefined }],
    });

    expect(feed.items[0]).not.toHaveProperty("link");
  });

  test("reports upstream errors when nothing could be built", () => {
    const feed = renderJson({
      channel,
      items: [],
      errors: ["Work (https://example.com/work.ics): 500"],
    });

    expect(feed.status).toBe("error");
    expect(feed.message).toContain("500");
    expect(feed.items).toHaveLength(0);
  });

  test("keeps success status when only some feeds fail", () => {
    const feed = renderJson({
      channel,
      items: [item],
      errors: ["Broken (https://example.com/broken.ics): 500"],
    });

    expect(feed.status).toBe("success");
    expect(feed.message).toBe("");
  });
});
