# syntax=docker/dockerfile:1
# ---------- deps ----------
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts && npm rebuild esbuild

# ---------- test: frontend unit + service regression tests ----------
FROM deps AS test
COPY . .
CMD ["npx", "vitest", "run"]

# ---------- build (talks to the API through /api, proxied by nginx) ----------
FROM deps AS build
COPY . .
ARG VITE_DATA_MODE=api
ARG VITE_API_URL=/api
ENV VITE_DATA_MODE=$VITE_DATA_MODE VITE_API_URL=$VITE_API_URL
RUN npm run build

# ---------- runtime ----------
FROM nginx:1.27-alpine AS runtime
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
