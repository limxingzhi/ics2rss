import { createApp } from "./app";
import { loadConfig } from "./config";
import { readFeedsFile } from "./feeds";
import { error as logError, log } from "./log";

try {
  const config = loadConfig();
  const feeds = await readFeedsFile(config.feedsFile);
  const app = createApp(config);
  const server = Bun.serve({
    port: config.port,
    hostname: config.host,
    fetch: app.fetch,
  });

  const displayHost = config.host === "0.0.0.0" ? "localhost" : config.host;
  log(`ics2rss listening on http://${displayHost}:${server.port}`);
  log(
    `serving ${feeds.length} feed(s) from ${config.feedsFile}: ${feeds
      .map((feed) => feed.id)
      .join(", ")}`,
  );
  log(`RSS: http://${displayHost}:${server.port}/rss`);
} catch (error) {
  logError(
    `ics2rss: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
