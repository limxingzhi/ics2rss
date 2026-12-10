import { createApp } from "./app";
import { loadConfig } from "./config";
import { readFeedsFile } from "./feeds";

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
  console.log(`ics2rss listening on http://${displayHost}:${server.port}`);
  console.log(
    `serving ${feeds.length} feed(s) from ${config.feedsFile}: ${feeds
      .map((feed) => feed.id)
      .join(", ")}`,
  );
  console.log(`RSS: http://${displayHost}:${server.port}/rss`);
} catch (error) {
  console.error(
    `ics2rss: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
