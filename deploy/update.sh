#!/bin/sh
# Pull-based roll-out, run on the server by cron.
#
# GitHub's runners cannot open SSH to this VPS, so the server watches the
# repository itself: every couple of minutes this script copies the compose
# file from main, pulls the images the workflow published, refreshes the API
# code a host may mount over its image and recreates the containers whose
# inputs changed. It is safe to run at any time.
set -eu

cd "$(dirname "$0")"

# Pulls can outlast the two-minute cron interval; two copies would fight over
# the same images and containers, so a later tick steps aside.
if command -v flock >/dev/null 2>&1; then
  exec 9>.update.lock
  flock -n 9 || exit 0
fi

# The API endpoint honours Cache-Control; raw.githubusercontent.com serves a
# stale copy of a file for minutes after a push, and a stale compose file once
# started the retired stack beside the current one.
RAW="https://api.github.com/repos/abmak/ethioquest/contents/deploy"
# A host that needs to differ from the published images (for example code
# mounted over a base image) keeps its additions in docker-compose.override.yml
# next to this file; the compose file from main still drives the rest.
COMPOSE="docker compose -f docker-compose.prod.yml"
[ -f docker-compose.override.yml ] && COMPOSE="$COMPOSE -f docker-compose.override.yml"
API_IMAGE="ghcr.io/abmak/ethioquest/api:latest"
WEB_IMAGE="ghcr.io/abmak/ethioquest/web:latest"

# The web image also carries the compiled API (see frontend/Dockerfile).
API_PAYLOAD=/opt/ethioquest-api
API_STAMP=.api-code.stamp

value() { sed -n "s|^$1=||p" .env | tail -n 1; }
set_value() {
  if grep -q "^$1=" .env; then
    sed -i "s|^$1=.*|$1=$2|" .env
  else
    printf '%s=%s\n' "$1" "$2" >>.env
  fi
}

# The host directory the running API has mounted at $1, if any.
mount_source() {
  cid="$($COMPOSE ps -q backend 2>/dev/null | head -n 1)"
  [ -n "$cid" ] || return 0
  docker inspect \
    --format '{{range .Mounts}}{{.Source}} {{.Destination}}{{"\n"}}{{end}}' \
    "$cid" 2>/dev/null | awk -v want="$1" '$2 == want { print $1; exit }'
}

# Copy the API build out of the web image into the directories the host mounts
# over the API container. Those directories used to be refreshed by hand, which
# meant a push could publish a new web bundle against a stale API. Runs only
# when the web image changed, so a normal tick does no work.
refresh_api_code() {
  WEB_ID="$(docker image inspect --format '{{.Id}}' "$WEB_IMAGE" 2>/dev/null || true)"
  [ -n "$WEB_ID" ] || return 0
  if [ -f "$API_STAMP" ] && [ "$(cat "$API_STAMP")" = "$WEB_ID" ]; then
    return 0
  fi

  dist_dir="$(mount_source /app/backend/dist)"
  prisma_dir="$(mount_source /app/backend/prisma)"
  if [ -z "$dist_dir" ] && [ -d code/dist ]; then dist_dir="$PWD/code/dist"; fi
  if [ -z "$prisma_dir" ] && [ -d code/prisma ]; then prisma_dir="$PWD/code/prisma"; fi
  # Only host directories can be written here; a named volume would arrive as
  # a bare name, and that mount is refreshed by recreating the container.
  if [ ! -d "$dist_dir" ] || [ ! -d "$prisma_dir" ]; then
    printf '%s\n' "$WEB_ID" >"$API_STAMP"
    return 0
  fi

  stage="$(mktemp -d)"
  cid="$(docker create "$WEB_IMAGE" 2>/dev/null || true)"
  if [ -n "$cid" ] \
    && docker cp "$cid:$API_PAYLOAD/." "$stage/" >/dev/null 2>&1 \
    && [ -d "$stage/dist" ] && [ -f "$stage/prisma/schema.prisma" ]; then
    docker rm -f "$cid" >/dev/null 2>&1
  else
    # An older web image from before the API payload existed; the next tick
    # retries once CI has published a newer one.
    if [ -n "$cid" ]; then docker rm -f "$cid" >/dev/null 2>&1; fi
    rm -rf "$stage"
    echo "$(date -Is) $WEB_IMAGE carries no API payload yet; retrying next tick" >&2
    return 0
  fi

  find "$dist_dir" -mindepth 1 -delete 2>/dev/null || true
  find "$prisma_dir" -mindepth 1 -delete 2>/dev/null || true
  cp -a "$stage/dist/." "$dist_dir/"
  cp -a "$stage/prisma/." "$prisma_dir/"
  rm -rf "$stage"
  API_CHANGED=1
}

[ -f .env ] || cp .env.example .env

# Follow the repository's compose file; a stale copy would roll the stack back.
tmp="$(mktemp)"
if curl -fsS --max-time 30 \
  -H "Accept: application/vnd.github.raw" \
  -H "X-GitHub-Api-Version: 2022-11-28" \
  "$RAW/docker-compose.prod.yml?ref=main" -o "$tmp"; then
  if ! cmp -s "$tmp" docker-compose.prod.yml; then
    mv "$tmp" docker-compose.prod.yml
    echo "$(date -Is) compose file updated from main"
  else
    rm -f "$tmp"
  fi
else
  rm -f "$tmp"
  echo "$(date -Is) could not reach GitHub, keeping the local compose file" >&2
fi

# The workflow moves these tags on every build, so roll-outs need no pinning.
[ "$(value API_IMAGE)" = "$API_IMAGE" ] || set_value API_IMAGE "$API_IMAGE"
[ "$(value WEB_IMAGE)" = "$WEB_IMAGE" ] || set_value WEB_IMAGE "$WEB_IMAGE"

# Without a domain Caddy is off and the web container is the public entry
# point, so it has to bind beyond loopback. Plain HTTP also means the session
# cookie must not be Secure, or the browser drops it and every like or comment
# looks signed out.
if [ -z "$(value DOMAIN)" ]; then
  if [ "$(value BEHIND_TLS_PROXY)" = "1" ]; then
    # TLS is terminated by the host's nginx (see https-setup.sh): keep the web
    # container on loopback and its session cookie Secure.
    [ "$(value WEB_BIND)" = "127.0.0.1" ] || set_value WEB_BIND 127.0.0.1
    [ "$(value COOKIE_SECURE)" = "true" ] || set_value COOKIE_SECURE true
  else
    export WEB_BIND=0.0.0.0
    [ "$(value COOKIE_SECURE)" = "false" ] || set_value COOKIE_SECURE false
  fi
fi

# A registry hiccup must not take a healthy stack down, so a failed refresh
# keeps the images that are already on the host and still applies the compose
# changes below.
if ! $COMPOSE pull -q; then
  echo "$(date -Is) could not refresh images; keeping the local ones" >&2
fi

# Stay quiet unless the roll-out changed something; cron would otherwise fill
# the log with "Container ... Running" every couple of minutes.
out="$(mktemp)"
trap 'rm -f "$out"' EXIT
if ! $COMPOSE up -d --remove-orphans >"$out" 2>&1; then
  echo "$(date -Is) roll-out failed"
  cat "$out"
  exit 1
fi
if grep -qiE 'recreated|created|started|error' "$out"; then
  echo "$(date -Is) roll-out applied"
  cat "$out"
fi

# A host that mounts code over the API image needs that code refreshed here;
# otherwise the API keeps serving the last build someone copied there by hand.
# Migrations run explicitly so the new schema lands even when a host overrides
# the image's start command, and the API is recreated to load the new code.
API_CHANGED=0
refresh_api_code
if [ "$API_CHANGED" = 1 ]; then
  # --entrypoint so a host's own start command cannot swallow the arguments.
  if ! $COMPOSE run --rm -T --entrypoint prisma backend migrate deploy >"$out" 2>&1; then
    echo "$(date -Is) API migrations failed"
    cat "$out"
    exit 1
  fi
  if ! $COMPOSE up -d --force-recreate backend >"$out" 2>&1; then
    echo "$(date -Is) API restart failed"
    cat "$out"
    exit 1
  fi
  printf '%s\n' "$WEB_ID" >"$API_STAMP"
  echo "$(date -Is) API code and migrations refreshed from $WEB_IMAGE"
fi

# Drop the release the stack just stopped using. `-a` only touches images no
# container references, which on this host is the previous release.
docker image prune -a -f >/dev/null 2>&1 || true
