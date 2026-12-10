# ics2rss

Small Bun server that turns a list of iCalendar (`.ics`) subscriptions into RSS.
Feed URLs live in a local text file; the server fetches them over HTTP, expands
recurring events, and serves everything as one RSS 2.0 feed.

## Run

```sh
bun install
cp feeds.example.txt feeds.txt   # edit with your ICS URLs
cp .env.example .env             # optional
bun start
```

Then point your reader at `http://localhost:3000/rss`.

## Docker

```sh
docker build -t ics2rss .
docker run --rm -p 3000:3000 \
  -v "$PWD/feeds.txt:/app/feeds.txt:ro" \
  ics2rss
```

Images are published to GitHub Container Registry by
`.github/workflows/publish.yml` on every push to `main`, tagged `latest` and
with the build date (`2026-12-10`):

```sh
docker run --rm -p 3000:3000 \
  -v "$PWD/feeds.txt:/app/feeds.txt:ro" \
  ghcr.io/limxingzhi/ics2rss:latest
```

The image never contains `feeds.txt`; mount it read-only or set `FEEDS_FILE`
to another path. Other settings are passed with `-e` as usual.

## Feeds file

The path is set with `FEEDS_FILE` (default `feeds.txt`). One feed per line:

```text
# [name|]url
Work|https://example.com/work.ics
Family|webcal://example.com/family.ics
https://example.com/other.ics
```

- Lines starting with `#` and blank lines are ignored.
- The name is optional; without it the hostname and path are used.
- `webcal://` URLs (what Apple Calendar shares) are fetched over HTTPS.
- Duplicate names get unique ids (`work`, `work-2`) used by `?feed=`.

## Endpoints

| Endpoint | Description |
| --- | --- |
| `GET /rss` | Combined RSS feed of every configured calendar |
| `GET /rss?feed=<id>` | RSS feed for one configured calendar |
| `GET /json` | Same feed as JSON, for the TRMNL Advanced RSS plugin |
| `GET /json?feed=<id>` | JSON feed for one configured calendar |
| `GET /rss?past=show` | Include events that have already ended |
| `GET /rss?past=hide` | Omit past events, overriding `SHOW_PAST` |
| `GET /health` | Per-feed cache status as JSON |

Events are expanded for recurring calendars and limited to the configured
window. Each item's `pubDate` is the event start, and its `guid` combines the
feed, event UID, and occurrence start so recurring events stay distinct. Item
descriptions end with a `Feed:` line naming the source calendar, taken from the
calendar's `X-WR-CALNAME` when present and the feeds-file name otherwise. With
`?feed=<id>`, the channel description is that calendar title; the combined feed
keeps `FEED_DESCRIPTION`.
Events that have already ended are skipped by default. An event still in
progress counts as upcoming, so a multi-day conference does not disappear until
it ends. Set `SHOW_PAST` or add `?past=show` to include past events; `?past=hide`
overrides `SHOW_PAST` on a single request.

A broken upstream feed is logged and skipped; the rest of the feed is still
served. If every selected feed failed, `/json` returns `status: "error"` with
the upstream errors in `message`; `/rss` stays a valid (empty) feed.

## TRMNL Advanced RSS plugin

The [Advanced RSS plugin](https://github.com/heroheman/trmnl_advanced_rss) does
not call `rsstojson-lake.vercel.app` itself when the recipe is forked: set the
plugin's `polling_url` to your own endpoint and point `rss_url` at it.

```yaml
polling_url: '{{ rss_url }}'
```

Then enter `https://<host>/json` as the RSS Feed. Items already carry the
`title`, `description`, `content`, `content_encoded`, and `preview_url` fields
the plugin's `transform.js` expects, so no converter hop is needed.

TRMNL fetches the URL from its own servers, so `<host>` must be publicly
reachable over HTTPS. A LAN address, `localhost`, or a tailnet-only
`tailscale serve` URL will fail with HTTP 400.

## Configuration

All settings are environment variables (Bun also loads `.env`):

| Variable | Default | Description |
| --- | --- | --- |
| `FEEDS_FILE` | `feeds.txt` | Path to the feeds text file |
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `CACHE_TTL_SECONDS` | `300` | Upstream cache time; `0` disables caching |
| `FETCH_TIMEOUT_SECONDS` | `15` | Timeout per upstream request |
| `WINDOW_PAST_DAYS` | `0` | Include events from this many days back |
| `WINDOW_FUTURE_DAYS` | `90` | Include events up to this many days ahead |
| `SHOW_PAST` | `false` | Include events that have already ended |
| `MAX_ITEMS` | `200` | Maximum items in the feed (RSS and JSON) |
| `FEED_TITLE` | `Calendar feeds` | RSS channel title |
| `FEED_DESCRIPTION` | `Upcoming events...` | RSS channel description |
| `FEED_LINK` | `http://localhost:<PORT>/` | RSS channel link |

## Development

```sh
bun test
bun run typecheck
bun run dev
```
