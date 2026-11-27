# syntax=docker/dockerfile:1.7
# One Dockerfile, several targets: `migrate`, `api` and `web` (see docker-compose.yml).

FROM node:24-bookworm-slim AS base
WORKDIR /repo
# Prisma's migration engine needs OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# ── Install all workspace dependencies (cached until a manifest changes) ──
FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/prisma.config.ts apps/api/
COPY apps/api/prisma apps/api/prisma
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci

# ── Build both apps ──
FROM deps AS builder
COPY . .
RUN npm run prisma:generate -w @oloodi/api && npm run build -w @oloodi/api
# Inlined into the browser bundle at build time: where browsers reach the API.
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN npm run build -w @oloodi/web

# ── One-shot: apply migrations and load demo data ──
FROM builder AS migrate
CMD ["npm", "run", "db:setup", "-w", "@oloodi/api"]

# ── Production dependencies only, for the API image ──
FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --omit=dev --ignore-scripts --workspace @oloodi/api

# ── API runtime ──
FROM node:24-bookworm-slim AS api
WORKDIR /repo
ENV NODE_ENV=production PORT=4000
COPY --from=prod-deps /repo/node_modules ./node_modules
COPY --from=builder /repo/apps/api/dist ./apps/api/dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=5s --timeout=3s --retries=10 \
  CMD node -e "fetch('http://localhost:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/api/dist/server.js"]

# ── Web runtime (Next.js standalone server) ──
FROM node:24-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder /repo/apps/web/.next/standalone ./
COPY --from=builder /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
