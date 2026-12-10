export type Feed = {
  id: string;
  name: string;
  url: string;
};

export class FeedFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FeedFileError";
  }
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "feed";
}

function defaultName(url: URL): string {
  const path = url.pathname.replace(/\/+$/, "");
  return path && path !== "/" ? `${url.hostname}${path}` : url.hostname;
}

export function parseFeedsFile(text: string): Feed[] {
  const feeds: Feed[] = [];
  const usedIds = new Set<string>();

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    const lineNumber = index + 1;
    if (!line || line.startsWith("#")) return;

    const separator = line.indexOf("|");
    const rawName = separator === -1 ? "" : line.slice(0, separator).trim();
    const rawUrl = (separator === -1 ? line : line.slice(separator + 1)).trim();

    if (!rawUrl) {
      throw new FeedFileError(
        `Line ${lineNumber}: expected [name|]url, got ${JSON.stringify(rawLine)}`,
      );
    }

    let url: URL;
    try {
      url = new URL(rawUrl.replace(/^webcal:/i, "https:"));
    } catch {
      throw new FeedFileError(
        `Line ${lineNumber}: invalid URL ${JSON.stringify(rawUrl)}`,
      );
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new FeedFileError(
        `Line ${lineNumber}: only http(s) and webcal URLs are supported, got ${JSON.stringify(rawUrl)}`,
      );
    }

    const name = rawName || defaultName(url);
    const baseId = slugify(name);
    let id = baseId;
    for (let suffix = 2; usedIds.has(id); suffix++) {
      id = `${baseId}-${suffix}`;
    }
    usedIds.add(id);

    feeds.push({ id, name, url: url.toString() });
  });

  if (feeds.length === 0) {
    throw new FeedFileError("No feeds found. Add at least one ICS URL to the file.");
  }

  return feeds;
}

export async function readFeedsFile(path: string): Promise<Feed[]> {
  const file = Bun.file(path);
  if (!(await file.exists())) {
    throw new FeedFileError(
      `Feeds file not found at ${path}. Create it or set FEEDS_FILE.`,
    );
  }
  return parseFeedsFile(await file.text());
}
