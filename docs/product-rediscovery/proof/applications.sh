#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Applications on a real Flowable, PostgREST and PostgreSQL, through the HTTP API of the real server process (applications.mts).
# Everything it starts is new, on free loopback ports, and removed at the end. Do not point it at a running installation.
# KEEP_LOG=<file>: keep the server's log there, and what the containers wrote in <file>.stack.
set -euo pipefail
cd "$(dirname "$0")/../../.."
umask 077
dir=$(mktemp -d)
name="pf-applications-${dir##*.}"
secret() { openssl rand -hex 20; }
export POSTGRES_PASSWORD AUTHENTICATOR_PASSWORD KEYCLOAK_DB_PASSWORD FLOWABLE_DB_PASSWORD FLOWABLE_REST_APP_ADMIN_PASSWORD
POSTGRES_PASSWORD=$(secret) AUTHENTICATOR_PASSWORD=$(secret) KEYCLOAK_DB_PASSWORD=$(secret) FLOWABLE_DB_PASSWORD=$(secret) FLOWABLE_REST_APP_ADMIN_PASSWORD=$(secret)
cleanup() {
  code=$?
  if [[ -n "${KEEP_LOG:-}" ]]; then for part in flow rest; do docker inspect -f '{{.State.Status}} oom={{.State.OOMKilled}} exit={{.State.ExitCode}}' "$name-$part"; docker logs --tail 400 "$name-$part"; done >"$KEEP_LOG.$$" 2>&1 || true; mv "$KEEP_LOG.$$" "$KEEP_LOG.stack"; fi
  docker rm -fv "$name-rest" "$name-flow" "$name-db" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  if [[ -n "${KEEP_LOG:-}" && -e "$dir/server.log" ]]; then cp "$dir/server.log" "$KEEP_LOG"; fi
  rm -rf "$dir"
  exit "$code"
}
trap cleanup EXIT
# Only images that are already here: nothing is downloaded.
run() { docker run -d --pull never --network "$name" "$@" >/dev/null; }
docker network create "$name" >/dev/null
# The platform's own first-start file makes the roles and databases.
run --name "$name-db" --network-alias db -e POSTGRES_PASSWORD -e AUTHENTICATOR_PASSWORD -e KEYCLOAK_DB_PASSWORD -e FLOWABLE_DB_PASSWORD \
  -v "$PWD/platform/postgres/init.sh:/docker-entrypoint-initdb.d/init.sh:ro" pgvector/pgvector:pg17
for _ in {1..120}; do if docker exec "$name-db" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi; sleep 0.5; done
docker cp app/sql "$name-db:/sql" >/dev/null
for _ in 1 2; do docker exec -e PGOPTIONS='-c client_min_messages=warning' -e DEMO_DATA=false -e PGUSER=postgres "$name-db" sh /sql/migrate.sh >/dev/null; done
# The public half of the key that will sign every token of this run; the private half stays in $dir.
node docs/product-rediscovery/proof/applications.mts keys "$dir"
PGRST_DB_URI="postgres://authenticator:$AUTHENTICATOR_PASSWORD@db:5432/postgres" PGRST_JWT_SECRET=$(cat "$dir/jwks.json") \
  run --name "$name-rest" -p 127.0.0.1::3000 -e PGRST_DB_URI -e PGRST_JWT_SECRET -e PGRST_DB_SCHEMAS=api -e PGRST_DB_ANON_ROLE=anon postgrest/postgrest:v12.2.3
SPRING_DATASOURCE_PASSWORD="$FLOWABLE_DB_PASSWORD" \
  run --name "$name-flow" -p 127.0.0.1::8080 -e SPRING_DATASOURCE_PASSWORD -e FLOWABLE_REST_APP_ADMIN_PASSWORD -e FLOWABLE_REST_APP_ADMIN_USER_ID=rest-admin \
  -e FLOWABLE_REST_APP_CREATE_DEMO_DEFINITIONS=false -e SPRING_DATASOURCE_URL=jdbc:postgresql://db:5432/flowable -e SPRING_DATASOURCE_USERNAME=flowable \
  -e SPRING_DATASOURCE_DRIVER_CLASS_NAME=org.postgresql.Driver flowable/flowable-rest:7.1.0
echo "commit $(git rev-parse --short HEAD)$(git diff --quiet HEAD -- app/server app/sql || echo ' with local changes'); $(docker inspect -f '{{.Config.Image}}' "$name-flow" "$name-rest" "$name-db" | paste -sd ' ')"
STACK="$name" STACK_DIR="$dir" node docs/product-rediscovery/proof/applications.mts
