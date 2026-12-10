import { resolve } from "node:path";

export type Config = {
  port: number;
  host: string;
  feedsFile: string;
  cacheTtlMs: number;
  fetchTimeoutMs: number;
  windowPastDays: number;
  windowFutureDays: number;
  showPast: boolean;
  maxItems: number;
  title: string;
  description: string;
  link: string;
};

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const DEFAULTS = {
  port: 3000,
  host: "0.0.0.0",
  feedsFile: "feeds.txt",
  cacheTtlSeconds: 300,
  fetchTimeoutSeconds: 15,
  windowPastDays: 0,
  windowFutureDays: 90,
  showPast: false,
  maxItems: 200,
};

function readInt(
  env: Record<string, string | undefined>,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  if (!/^-?\d+$/.test(raw)) {
    throw new ConfigError(`${name} must be an integer, got ${JSON.stringify(raw)}`);
  }
  const value = Number(raw);
  if (value < min || value > max) {
    throw new ConfigError(`${name} must be between ${min} and ${max}, got ${value}`);
  }
  return value;
}

function readBool(
  env: Record<string, string | undefined>,
  name: string,
  fallback: boolean,
): boolean {
  const raw = env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  if (["1", "true", "yes", "on"].includes(raw)) return true;
  if (["0", "false", "no", "off"].includes(raw)) return false;
  throw new ConfigError(
    `${name} must be a boolean (1/0, true/false), got ${JSON.stringify(env[name])}`,
  );
}

function readUrl(
  env: Record<string, string | undefined>,
  name: string,
  fallback: string,
): string {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("unsupported protocol");
    }
    return raw;
  } catch {
    throw new ConfigError(`${name} must be an http(s) URL, got ${JSON.stringify(raw)}`);
  }
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): Config {
  const port = readInt(env, "PORT", DEFAULTS.port, 0, 65535);
  const host = env.HOST?.trim() || DEFAULTS.host;
  const feedsFile = resolve(env.FEEDS_FILE?.trim() || DEFAULTS.feedsFile);

  return {
    port,
    host,
    feedsFile,
    cacheTtlMs:
      readInt(env, "CACHE_TTL_SECONDS", DEFAULTS.cacheTtlSeconds, 0, 86_400) *
      1000,
    fetchTimeoutMs:
      readInt(
        env,
        "FETCH_TIMEOUT_SECONDS",
        DEFAULTS.fetchTimeoutSeconds,
        1,
        300,
      ) * 1000,
    windowPastDays: readInt(env, "WINDOW_PAST_DAYS", DEFAULTS.windowPastDays, 0, 365),
    windowFutureDays: readInt(
      env,
      "WINDOW_FUTURE_DAYS",
      DEFAULTS.windowFutureDays,
      0,
      3650,
    ),
    showPast: readBool(env, "SHOW_PAST", DEFAULTS.showPast),
    maxItems: readInt(env, "MAX_ITEMS", DEFAULTS.maxItems, 1, 5000),
    title: env.FEED_TITLE?.trim() || "Calendar feeds",
    description:
      env.FEED_DESCRIPTION?.trim() ||
      "Upcoming events from subscribed iCalendar feeds.",
    link: readUrl(env, "FEED_LINK", `http://localhost:${port}/`),
  };
}
