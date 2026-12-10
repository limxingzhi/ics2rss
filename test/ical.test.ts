import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Feed } from "../src/feeds";
import { filterUpcoming, icsToItems } from "../src/ical";

const feed: Feed = {
  id: "work",
  name: "Work",
  url: "https://example.com/work.ics",
};

const body = readFileSync(
  join(import.meta.dir, "fixtures", "basic.ics"),
  "utf8",
);

function convert(overrides: Partial<Parameters<typeof icsToItems>[2]> = {}) {
  return icsToItems(body, feed, {
    now: new Date("2024-12-02T12:00:00Z"),
    pastDays: 0,
    futureDays: 90,
    ...overrides,
  });
}

describe("icsToItems", () => {
  test("converts events in the window, expanding recurrences", () => {
    const items = convert();

    expect(items.map((item) => item.title)).toEqual([
      "Daily standup & sync",
      "Weekly review",
      "Weekly review",
      "Weekly review",
      "Weekly review",
      "Christmas",
    ]);
    expect(items.map((item) => item.date.toISOString())).toEqual([
      "2024-12-02T09:00:00.000Z",
      "2024-12-03T15:00:00.000Z",
      "2024-12-10T15:00:00.000Z",
      "2024-12-17T15:00:00.000Z",
      "2024-12-24T15:00:00.000Z",
      new Date(2024, 11, 25).toISOString(),
    ]);
  });

  test("skips cancelled and out-of-window events", () => {
    const titles = convert().map((item) => item.title);
    expect(titles).not.toContain("Cancelled meeting");
    expect(titles).not.toContain("Far future");
  });

  test("builds item details with times, location, categories and link", () => {
    const [standup] = convert();

    expect(standup?.guid).toBe(
      "work:standup@example.com:2024-12-02T09:00:00.000Z",
    );
    expect(standup?.link).toBe("https://example.com/events/standup");
    expect(standup?.categories).toEqual(["Work", "Team"]);
    expect(standup?.description).toContain(
      "<p>Agenda:<br>- blockers<br>- status &lt;draft&gt;</p>",
    );
    expect(standup?.description).toContain(
      "<strong>When:</strong> Mon, Dec 2, 2024, 9:00 AM - 9:15 AM (UTC)",
    );
    expect(standup?.description).toContain(
      "<strong>Where:</strong> Room 4",
    );
    expect(standup?.description).toContain("<strong>Feed:</strong> Work");
  });

  test("uses the calendar name from X-WR-CALNAME as the feed title", () => {
    const items = icsToItems(
      `BEGIN:VCALENDAR
VERSION:2.0
X-WR-CALNAME:Team <Calendar>
BEGIN:VEVENT
UID:one@example.com
DTSTAMP:20240101T000000Z
DTSTART:20241202T090000Z
DTEND:20241202T100000Z
SUMMARY:Planning
END:VEVENT
END:VCALENDAR`,
      feed,
      {
        now: new Date("2024-12-02T12:00:00Z"),
        pastDays: 0,
        futureDays: 30,
      },
    );

    expect(items).toHaveLength(1);
    expect(items[0]?.description).toContain(
      "<strong>Feed:</strong> Team &lt;Calendar&gt;",
    );
  });

  test("records the event end so past events can be filtered", () => {
    const [standup] = convert();

    expect(standup?.end.toISOString()).toBe("2024-12-02T09:15:00.000Z");
  });

  test("filterUpcoming drops events that already ended", () => {
    const upcoming = filterUpcoming(
      convert(),
      new Date("2024-12-02T12:00:00Z"),
    );

    expect(upcoming.map((item) => item.title)).toEqual([
      "Weekly review",
      "Weekly review",
      "Weekly review",
      "Weekly review",
      "Christmas",
    ]);
  });

  test("filterUpcoming keeps events that are still running", () => {
    const now = new Date("2024-12-02T12:00:00Z");
    const items = convert().map((item) =>
      item.title === "Daily standup & sync"
        ? { ...item, end: new Date("2024-12-02T13:00:00Z") }
        : item,
    );

    expect(filterUpcoming(items, now).map((item) => item.title)).toContain(
      "Daily standup & sync",
    );
  });

  test("marks all-day events", () => {
    const christmas = convert().find((item) => item.title === "Christmas");

    expect(christmas?.description).toContain(
      "<strong>When:</strong> Wed, Dec 25, 2024 (all day)",
    );
    expect(christmas?.link).toBeUndefined();
  });

  test("includes an event that started before the window but is ongoing", () => {
    const items = icsToItems(
      `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:ongoing@example.com
DTSTAMP:20240101T000000Z
DTSTART:20241201T000000Z
DTEND:20241204T000000Z
SUMMARY:Conference
END:VEVENT
END:VCALENDAR`,
      feed,
      {
        now: new Date("2024-12-02T12:00:00Z"),
        pastDays: 0,
        futureDays: 30,
      },
    );

    expect(items.map((item) => item.title)).toEqual(["Conference"]);
  });
});
