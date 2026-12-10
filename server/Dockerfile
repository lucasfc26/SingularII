# syntax=docker/dockerfile:1
# ---------- deps: install everything once (prisma CLI + tsx are needed at runtime for migrate/seed) ----------
FROM node:22-bookworm-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY prisma ./prisma
RUN npx prisma generate

# ---------- test: unit + integration (regression) suite against a real Postgres ----------
FROM deps AS test
COPY . .
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec ./node_modules/.bin/vitest run"]

# ---------- build ----------
FROM deps AS build
COPY . .
RUN npm run build

# ---------- runtime ----------
FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=3333 NPM_CONFIG_UPDATE_NOTIFIER=false
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY prisma ./prisma
# the seed reuses the feature catalog from the sources (run with tsx)
COPY src ./src
# uploaded files (mounted as a volume by docker compose)
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 3333
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://localhost:3333/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# apply migrations, seed when the database is empty (idempotent), then start
# `exec` replaces the shell with node, so node receives SIGTERM from `docker stop` and exits cleanly
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && ./node_modules/.bin/tsx prisma/seed.ts && exec node dist/index.js"]
