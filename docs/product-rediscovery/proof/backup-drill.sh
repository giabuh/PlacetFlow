#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Run the existing backup tools against a private copy of one quiescent fixture.
# The tools never see the checkout's .env, Compose file, volumes or services.
backup_drill() (
  set -euo pipefail
  local fixture="$pg" work isolated expected files table
  work=$(mktemp -d)
  isolated="pfdrill$(openssl rand -hex 12)"
  unset COMPOSE_PROFILES COMPOSE_ENV_FILES COMPOSE_PATH_SEPARATOR
  export COMPOSE_PROJECT_NAME="$isolated" COMPOSE_FILE="$work/compose.yml"
  mkdir "$work/scripts"
  cp scripts/{sao-luu,khoi-phuc}.sh "$work/scripts/"
  cd "$work"
  printf 'COMPOSE_PROJECT_NAME=%s\nPOSTGRES_PASSWORD=%s\n' "$isolated" "$pw" >.env
  cat >compose.yml <<'YAML'
services:
  postgres:
    image: pgvector/pgvector:pg17
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
      - s3data:/sample
    healthcheck:
      test: ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]
      interval: 1s
      retries: 45
volumes:
  pgdata: {}
  s3data: {}
YAML
  # Only the database and files exist in this profile. Avoid contacting any host services.
  cat >scripts/smoke.sh <<'SH'
#!/bin/sh
set -eu
docker compose exec -T postgres pg_isready -h 127.0.0.1 -U postgres
SH
  chmod +x scripts/smoke.sh
  [[ "$isolated" =~ ^pfdrill[a-f0-9]{24}$ ]]
  [[ -z "$(docker ps -aq --filter label=com.docker.compose.project="$isolated")" ]]
  [[ -z "$(docker volume ls -q --filter name="^${isolated}_")" ]]
  trap 'docker compose down --volumes --remove-orphans >/dev/null 2>&1 || true; cd /; rm -rf -- "$work"' EXIT
  docker compose up -d --wait postgres
  pg=$(docker compose ps -q postgres)
  [[ -n "$pg" && "$pg" != "$fixture" ]]
  docker exec "$fixture" pg_dumpall -U postgres --roles-only |
    sed '/^CREATE ROLE postgres;$/d' |
    docker exec -i "$pg" psql -Xq -U postgres -v ON_ERROR_STOP=1
  docker exec "$fixture" pg_dump -U postgres -Fc postgres |
    docker exec -i "$pg" pg_restore -U postgres --exit-on-error -d postgres
  expected=$(snapshot postgres)
  [[ "$expected" == "$(pg="$fixture" snapshot postgres)" ]]
  case "$1" in
    studio) table=studio_release ;;
    equipment) table=register_row ;;
    *) return 1 ;;
  esac
  docker exec "$pg" psql -Xq -U postgres -c "COPY api.$table TO STDOUT CSV HEADER" > records.csv
  [[ $(wc -l <records.csv) -gt 1 ]]
  docker cp records.csv "$pg:/sample/records.csv"
  files=$(docker exec "$pg" sha256sum /sample/records.csv)
  ./scripts/sao-luu.sh initial
  docker exec "$pg" sh -c 'echo changed > /sample/records.csv'
  docker exec "$pg" psql -Xq -U postgres -c 'create table api.after_backup(dummy integer)'
  [[ "$expected" != "$(snapshot postgres)" ]]
  ./scripts/khoi-phuc.sh initial --yes
  pg=$(docker compose ps -q postgres)
  [[ -n "$pg" && "$(snapshot postgres)" == "$expected" ]]
  [[ "$files" == "$(docker exec "$pg" sha256sum /sample/records.csv)" ]]
  docker exec "$pg" psql -XqAt -U postgres -c "select has_table_privilege('app_user','api.$table','SELECT')" | grep -qx f
  echo "Backup tools restored $1 rows, role restriction and exported file bytes in a separate Compose project."
)
