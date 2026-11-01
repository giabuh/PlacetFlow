#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# SQL tests without the compose stack: a throwaway PostgreSQL with the Tier 1 roles, the app migrations run twice, then
# app/sql/tests/*.sql. Two backends, chosen by what this machine has:
#   - server binaries under /usr/lib/postgresql/<n>/bin: a local cluster on port 55432 (needs root and a postgres user);
#   - otherwise: a container from the production image, published on a free loopback port (needs Docker).
# --then <command…>: run after the tests against the migrated database. PGHOST, PGPORT and PGUSER are exported, and so
# is PSQL, the psql command to use: it may be `docker exec`, so give it files on stdin and expand it unquoted.
set -euo pipefail
cd "$(dirname "$0")/.."

if compgen -G '/usr/lib/postgresql/*/bin/initdb' >/dev/null; then
  BIN=$(dirname "$(ls -d /usr/lib/postgresql/*/bin/initdb | sort -V | tail -1)")
  D=$(mktemp -d); chown postgres "$D"
  su postgres -c "$BIN/initdb -D $D/data -U postgres -A trust >/dev/null"
  su postgres -c "$BIN/pg_ctl -D $D/data -o '-p 55432 -k $D' -l $D/log start >/dev/null"
  trap 'su postgres -c "$BIN/pg_ctl -D $D/data stop -m immediate >/dev/null"; rm -rf "$D"' EXIT
  export PGHOST=$D PGPORT=55432 PGUSER=postgres PSQL=psql
else
  C=dxos-sql-test-$$
  trap 'docker rm -f "$C" >/dev/null 2>&1 || true' EXIT
  docker run -d --rm --name "$C" -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1::5432 pgvector/pgvector:pg17 >/dev/null
  # Over TCP on purpose: the image's temporary init server listens on the unix socket only, then shuts down.
  for _ in {1..120}; do docker exec "$C" pg_isready -q -h 127.0.0.1 && break; sleep 0.5; done
  docker exec "$C" pg_isready -q -h 127.0.0.1 || { echo "PostgreSQL in $C did not become ready" >&2; exit 1; }
  ADDR=$(docker port "$C" 5432/tcp)
  export PGHOST=127.0.0.1 PGPORT=${ADDR##*:} PGUSER=postgres PSQL="docker exec -i $C psql -U postgres"
fi

P="$PSQL -v ON_ERROR_STOP=1 -q"
$P <<'SQL'
CREATE ROLE authenticator LOGIN NOINHERIT; CREATE ROLE anon NOLOGIN; CREATE ROLE app_user NOLOGIN; CREATE ROLE app_service NOLOGIN;
GRANT anon, app_user, app_service TO authenticator;
CREATE SCHEMA api;
GRANT USAGE ON SCHEMA api TO anon, app_user, app_service;
ALTER DEFAULT PRIVILEGES IN SCHEMA api GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA api GRANT USAGE ON SEQUENCES TO app_user;
SQL
for pass in 1 2; do for f in app/sql/*.sql; do $P < "$f" >/dev/null; done; done
for f in app/sql/tests/*.sql; do echo "== $f"; $P < "$f" >/dev/null; done
echo "SQL tests passed"
if [ "${1:-}" = --then ]; then shift; "$@"; fi
