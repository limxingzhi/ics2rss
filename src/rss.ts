import { escapeXml } from "./escape";
import type { RssItem } from "./ical";

export type Channel = {
  title: string;
  link: string;
  description: string;
  selfUrl?: string;
};

export type RenderOptions = {
  channel: Channel;
  items: RssItem[];
  lastBuildDate?: Date;
};

function rfc822(date: Date): string {
  return date.toUTCString();
}

export function renderRss(options: RenderOptions): string {
  const { channel, items } = options;
  const lastBuildDate = options.lastBuildDate ?? new Date();
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(channel.title)}</title>`,
    `    <link>${escapeXml(channel.link)}</link>`,
    `    <description>${escapeXml(channel.description)}</description>`,
    `    <lastBuildDate>${rfc822(lastBuildDate)}</lastBuildDate>`,
    "    <generator>ics2rss</generator>",
  ];

  if (channel.selfUrl) {
    lines.push(
      `    <atom:link href="${escapeXml(channel.selfUrl)}" rel="self" type="application/rss+xml"/>`,
    );
  }

  for (const item of items) {
    lines.push("    <item>");
    lines.push(`      <title>${escapeXml(item.title)}</title>`);
    if (item.link) {
      lines.push(`      <link>${escapeXml(item.link)}</link>`);
    }
    lines.push(
      `      <guid isPermaLink="false">${escapeXml(item.guid)}</guid>`,
    );
    lines.push(`      <pubDate>${rfc822(item.date)}</pubDate>`);
    lines.push(
      `      <description>${escapeXml(item.description)}</description>`,
    );
    for (const category of item.categories) {
      lines.push(`      <category>${escapeXml(category)}</category>`);
    }
    lines.push("    </item>");
  }

  lines.push("  </channel>", "</rss>", "");
  return lines.join("\n");
}
