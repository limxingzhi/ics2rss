FROM oven/bun:1.4.5-alpine AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM alpine:3.24
RUN apk add --no-cache libstdc++
COPY --from=deps /usr/local/bin/bun /usr/local/bin/bun

WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src

ENV BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 \
    NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    FEEDS_FILE=/app/feeds.txt
USER 1000:1000
EXPOSE 3000
CMD ["/usr/local/bin/bun", "run", "src/index.ts"]
