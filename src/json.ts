import type { RenderOptions } from "./rss";
import type { RssItem } from "./ical";

export type JsonItem = {
  title: string;
  link?: string;
  guid: string;
  guid_isPermaLink: string;
  pubDate: string;
  description: string;
  content: string;
  content_encoded: string;
  preview_url: string;
};

export type JsonFeed = {
  status: "success" | "error";
  message: string;
  title: string;
  link: string;
  description: string;
  image: string;
  items: JsonItem[];
};

export type JsonRenderOptions = RenderOptions & {
  errors?: string[];
};

function toItem(item: RssItem): JsonItem {
  return {
    title: item.title,
    ...(item.link ? { link: item.link } : {}),
    guid: item.guid,
    guid_isPermaLink: "false",
    pubDate: item.date.toUTCString(),
    description: item.description,
    content: item.description,
    content_encoded: item.description,
    preview_url: "",
  };
}

export function renderJson(options: JsonRenderOptions): JsonFeed {
  const { channel, items } = options;
  const errors = options.errors ?? [];
  const failed = items.length === 0 && errors.length > 0;

  return {
    status: failed ? "error" : "success",
    message: failed ? errors.join("\n") : "",
    title: channel.title,
    link: channel.link,
    description: channel.description,
    image: "",
    items: items.map(toItem),
  };
}
