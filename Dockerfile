# ---- 1. build the Astro frontend ----
FROM oven/bun:1.3-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json* web/bun.lock* ./
RUN bun install --frozen-lockfile
COPY src/locales.ts src/seo-text.ts /src/
COPY web/ ./
RUN bun run build

# ---- 2. backend deps ----
FROM oven/bun:1.3-alpine AS deps
WORKDIR /app
COPY package.json bun.lock* ./
RUN bun install --production --frozen-lockfile

# ---- 3. runtime ----
FROM oven/bun:1.3-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8888 WEB_DIST=/app/web/dist
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY --from=web /web/dist ./web/dist
# The server's private key for sealed API keys lives here (a volume in docker-compose.yml)
RUN mkdir -p /data && chown bun:bun /data
ENV DATA_DIR=/data
# The commit this image is built from, shown on /privacy (docker-compose.yml passes it); empty: not shown.
ARG SOURCE_COMMIT=
ENV SOURCE_COMMIT=$SOURCE_COMMIT
USER bun
EXPOSE 8888
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8888/api/engines >/dev/null || exit 1
CMD ["bun", "src/server.ts"]
