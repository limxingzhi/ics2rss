import { describe, expect, test } from "bun:test";
import { FeedFileError, parseFeedsFile } from "../src/feeds";

describe("parseFeedsFile", () => {
  test("parses named and unnamed feeds, skipping comments and blanks", () => {
    const feeds = parseFeedsFile(`
# a comment
Work|https://example.com/work.ics

  Personal | https://example.com/personal.ics
https://example.com/other.ics
`);

    expect(feeds).toEqual([
      {
        id: "work",
        name: "Work",
        url: "https://example.com/work.ics",
      },
      {
        id: "personal",
        name: "Personal",
        url: "https://example.com/personal.ics",
      },
      {
        id: "example-com-other-ics",
        name: "example.com/other.ics",
        url: "https://example.com/other.ics",
      },
    ]);
  });

  test("converts webcal URLs to https, like Apple Calendar subscriptions", () => {
    const feeds = parseFeedsFile(
      "Family|webcal://example.com/family.ics\nwebcal://example.com/solo.ics",
    );

    expect(feeds[0]?.url).toBe("https://example.com/family.ics");
    expect(feeds[1]?.url).toBe("https://example.com/solo.ics");
  });

  test("gives duplicate names unique ids", () => {
    const feeds = parseFeedsFile(
      "Work|https://example.com/a.ics\nWork|https://example.com/b.ics",
    );

    expect(feeds.map((feed) => feed.id)).toEqual(["work", "work-2"]);
  });

  test("rejects a line without a URL", () => {
    expect(() => parseFeedsFile("Work|")).toThrow(FeedFileError);
    expect(() => parseFeedsFile("Work|")).toThrow(/Line 1/);
  });

  test("rejects unsupported schemes", () => {
    expect(() => parseFeedsFile("ftp://example.com/a.ics")).toThrow(
      /only http\(s\) and webcal/,
    );
  });

  test("rejects an empty feed list", () => {
    expect(() => parseFeedsFile("# nothing here\n\n")).toThrow(
      /No feeds found/,
    );
  });
});
