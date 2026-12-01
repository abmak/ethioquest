# አዲስ ማዕድ (Addis Maed) web — build from the repository root:
#   docker build -f frontend/Dockerfile -t community-hub-web .
FROM node:20-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm ci --workspace frontend --include-workspace-root --no-audit --no-fund

COPY frontend ./frontend
RUN npm run build --workspace frontend

# The production host on 196.189.155.179 cannot unpack the API image (its
# container store fails committing the largest layer), so it runs the API from
# directories bind-mounted over an older base image. This image carries the
# compiled API and its migrations too, and deploy/update.sh copies them into
# those directories on every roll-out — otherwise a push would ship a new web
# bundle next to a stale API.
FROM node:20-bookworm-slim AS api
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm ci --workspace backend --include-workspace-root --no-audit --no-fund

COPY backend ./backend
RUN npm run build --workspace backend

FROM nginx:1.27-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
COPY --from=api /app/backend/dist /opt/ethioquest-api/dist
COPY --from=api /app/backend/prisma /opt/ethioquest-api/prisma
EXPOSE 80
