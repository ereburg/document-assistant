FROM oven/bun:1.5.0 AS bun
FROM node:22-bookworm-slim AS base
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY vendor/kotsarstvo-ui-*.tgz ./vendor/
COPY apps/browser/package.json ./apps/browser/
COPY packages/core/package.json ./packages/core/
COPY packages/ui/package.json ./packages/ui/
COPY packages/demo-data/package.json ./packages/demo-data/

FROM base AS production-deps
RUN bun install --production --frozen-lockfile

FROM base AS build
RUN bun install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN bun run build

FROM base AS runner
ENV NODE_ENV=production
ENV UPLOADS_DIR=/app/data/uploads
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src ./src
COPY --from=build /app/packages ./packages
COPY --from=build /app/eval/demo ./eval/demo
COPY --from=build /app/eval/docs ./eval/docs
COPY --from=build /app/next.config.ts ./next.config.ts
RUN mkdir -p /app/data/uploads /app/.next/cache && chown -R node:node /app/data /app/.next/cache
USER node
EXPOSE 3000
CMD ["node", "--experimental-strip-types", "scripts/docker-entrypoint.ts"]
