import ical, {
  type DateWithTimeZone,
  type EventInstance,
  type VEvent,
} from "node-ical";
import { escapeXml } from "./escape";
import type { Feed } from "./feeds";

export type RssItem = {
  title: string;
  link?: string;
  description: string;
  guid: string;
  date: Date;
  end: Date;
  categories: string[];
};

export type ConvertOptions = {
  now?: Date;
  pastDays: number;
  futureDays: number;
};

export type CalendarFeed = {
  title: string;
  items: RssItem[];
};

function paramText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (
    value &&
    typeof value === "object" &&
    "val" in value &&
    typeof (value as { val: unknown }).val === "string"
  ) {
    return (value as { val: string }).val;
  }
  return undefined;
}

function zoneOf(date: DateWithTimeZone): string | undefined {
  const zone = date.tz;
  if (!zone) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(date);
    return zone;
  } catch {
    return undefined;
  }
}

function formatDay(date: Date, zone?: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(zone ? { timeZone: zone } : {}),
  }).format(date);
}

function formatTime(date: Date, zone?: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    ...(zone ? { timeZone: zone } : {}),
  }).format(date);
}

function formatZoneName(date: Date, zone: string): string | undefined {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    timeZoneName: "short",
  })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value;
}

function formatWhen(
  start: DateWithTimeZone,
  end: DateWithTimeZone,
  fullDay: boolean,
): string {
  const zone = zoneOf(start);

  if (fullDay) {
    const lastDay = new Date(end.getTime() - 24 * 60 * 60 * 1000);
    const multiDay = lastDay > start;
    return `${formatDay(start, zone)}${
      multiDay ? ` - ${formatDay(lastDay, zone)}` : ""
    } (all day)`;
  }

  const startDay = formatDay(start, zone);
  const endDay = formatDay(end, zone);
  const times =
    startDay === endDay
      ? `${startDay}, ${formatTime(start, zone)} - ${formatTime(end, zone)}`
      : `${startDay}, ${formatTime(start, zone)} - ${endDay}, ${formatTime(
          end,
          zone,
        )}`;
  const zoneName = zone ? formatZoneName(start, zone) : undefined;

  return zoneName ? `${times} (${zoneName})` : times;
}

function eventLink(event: VEvent, feed: Feed): string | undefined {
  const raw = paramText(event.url)?.trim();
  if (!raw) return undefined;
  try {
    const url = new URL(raw, feed.url);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.toString();
    }
  } catch {
    // no usable link for this event
  }
  return undefined;
}

function calendarTitle(parsed: Record<string, unknown>, feed: Feed): string {
  const calendar = parsed.vcalendar as Record<string, unknown> | undefined;
  return paramText(calendar?.["WR-CALNAME"])?.trim() || feed.name;
}

export function icsToCalendar(
  body: string,
  feed: Feed,
  options: ConvertOptions,
): CalendarFeed {
  const parsed = ical.sync.parseICS(body);
  const feedTitle = calendarTitle(parsed, feed);
  const now = options.now ?? new Date();
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - options.pastDays);
  const to = new Date(now);
  to.setHours(0, 0, 0, 0);
  to.setDate(to.getDate() + options.futureDays + 1);

  const items: RssItem[] = [];
  const seen = new Set<string>();

  const addItem = (
    event: VEvent,
    start: DateWithTimeZone,
    end: DateWithTimeZone,
    fullDay: boolean,
  ) => {
    if (start >= to || end < from) return;

    const guid = `${feed.id}:${event.uid ?? "no-uid"}:${start.toISOString()}`;
    if (seen.has(guid)) return;
    seen.add(guid);

    const description: string[] = [];
    const details = paramText(event.description)?.trim();
    if (details) {
      description.push(
        `<p>${escapeXml(details).replace(/\r?\n/g, "<br>")}</p>`,
      );
    }
    description.push(
      `<p><strong>When:</strong> ${escapeXml(formatWhen(start, end, fullDay))}</p>`,
    );
    const location = paramText(event.location)?.trim();
    if (location) {
      description.push(`<p><strong>Where:</strong> ${escapeXml(location)}</p>`);
    }
    const organizer = paramText(event.organizer)?.trim();
    if (organizer) {
      description.push(
        `<p><strong>Organizer:</strong> ${escapeXml(organizer)}</p>`,
      );
    }
    description.push(`<p><strong>Feed:</strong> ${escapeXml(feedTitle)}</p>`);

    items.push({
      title: paramText(event.summary)?.trim() || "(untitled event)",
      link: eventLink(event, feed),
      description: description.join(""),
      guid,
      date: start,
      end,
      categories: event.categories ?? [],
    });
  };

  for (const component of Object.values(parsed)) {
    if (!component || component.type !== "VEVENT") continue;
    const event = component as VEvent;
    if (event.status === "CANCELLED") continue;
    if (!event.start || Number.isNaN(event.start.getTime())) continue;

    if (event.rrule) {
      let instances: EventInstance[];
      try {
        instances = ical.expandRecurringEvent(event, {
          from,
          to,
          expandOngoing: true,
        });
      } catch (error) {
        console.warn(
          `ics2rss: cannot expand recurring event "${event.uid}" from ${feed.name}:`,
          error instanceof Error ? error.message : error,
        );
        continue;
      }
      for (const instance of instances) {
        addItem(instance.event, instance.start, instance.end, instance.isFullDay);
      }
      continue;
    }

    const fullDay = event.datetype === "date";
    const end =
      event.end ??
      (fullDay
        ? new Date(event.start.getTime() + 24 * 60 * 60 * 1000)
        : event.start);
    addItem(event, event.start, end, fullDay);
  }

  items.sort((a, b) => a.date.getTime() - b.date.getTime());
  return { title: feedTitle, items };
}

export function icsToItems(
  body: string,
  feed: Feed,
  options: ConvertOptions,
): RssItem[] {
  return icsToCalendar(body, feed, options).items;
}

export function filterUpcoming(items: RssItem[], now: Date): RssItem[] {
  return items.filter((item) => item.end.getTime() >= now.getTime());
}
