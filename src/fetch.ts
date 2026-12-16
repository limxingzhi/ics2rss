import type { Feed } from "./feeds";
import { icsToCalendar, type CalendarFeed } from "./ical";
import { log } from "./log";

export type FetchFeedOptions = {
  timeoutMs: number;
  pastDays: number;
  futureDays: number;
  now?: Date;
  fetchImpl?: typeof fetch;
};

export async function fetchFeed(
  feed: Feed,
  options: FetchFeedOptions,
): Promise<CalendarFeed> {
  const fetchImpl = options.fetchImpl ?? fetch;
  log(`ics2rss: fetching ${feed.url}`);
  const response = await fetchImpl(feed.url, {
    headers: {
      accept: "text/calendar, text/plain;q=0.9, */*;q=0.8",
      "user-agent": "ics2rss/0.1",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(options.timeoutMs),
  });

  if (!response.ok) {
    const detail = response.statusText ? ` ${response.statusText}` : "";
    throw new Error(`HTTP ${response.status}${detail}`);
  }

  const body = await response.text();
  if (!/BEGIN:VCALENDAR/i.test(body)) {
    throw new Error(
      "response is not an iCalendar file (missing BEGIN:VCALENDAR)",
    );
  }

  return icsToCalendar(body, feed, {
    now: options.now,
    pastDays: options.pastDays,
    futureDays: options.futureDays,
  });
}
