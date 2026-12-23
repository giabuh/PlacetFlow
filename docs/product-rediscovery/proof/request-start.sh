#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# The same submission sent by many sessions at once (app/sql/049_request_start.sql). Only the disposable database created here
# receives SQL.
set -euo pipefail
cd "$(dirname "$0")/../../.."
db=$(docker run --rm -d --name "pf-request-start-$$-$RANDOM" --network none --tmpfs /var/lib/postgresql/data:rw,size=512m \
  -e POSTGRES_HOST_AUTH_METHOD=trust pgvector/pgvector:pg17)
out=$(mktemp -d)
trap 'docker rm -fv "$db" >/dev/null; rm -rf "$out"' EXIT
for _ in {1..120}; do
  if docker exec "$db" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
  sleep 0.5
done
sql() { docker exec -i "$db" psql -X -q -At -U postgres -v ON_ERROR_STOP=1 "$@"; }
sql <<'SQL'
create role anon; create role app_user; create role app_service;
create schema api;
grant usage on schema api to app_service, app_user, anon;
SQL
for _ in 1 2; do for f in 001_app 049_request_start; do sql <"app/sql/$f.sql"; done; done
r=11111111-1111-4111-8111-111111111111
is() { [[ "$2" == "$3" ]] || { echo "FAIL $1: expected $3, got $2" >&2; exit 1; }; echo "ok $1"; }
service() { sql -c 'set role app_service' -c "select $1"; }

for i in {1..20}; do service "api.request_reserve('lan','$r','flow','d1')" >"$out/r$i" & done
wait
is 'one of twenty may start the case' "$(cat "$out"/r* | grep -c '"state": "reserved"')" 1
is 'the rest are told it is there' "$(cat "$out"/r* | grep -c '"state": "repeat"')" 19
id=$(sql -c 'select id from api.request_start')
is 'other values are not taken for the first ones' "$(service "api.request_reserve('lan','$r','flow','d2')->>'state'")" conflict
sql -c "update api.request_start set attempted_at=now()-interval '11 minutes'"
for i in {1..20}; do service "api.request_retry('$id')" >"$out/t$i" & done
wait
is 'one of twenty takes over a lost start' "$(cat "$out"/t* | grep -c '^t$')" 1
for i in {1..20}; do service "api.request_attach('$id','p1','A') is not null" >"$out/a$i" & done
wait
is 'twenty records of one case all succeed' "$(cat "$out"/a* | grep -c '^t$')" 20
is 'with one line in the list' "$(sql -c 'select count(*) from api.requests')" 1
echo 'request-start: passed'
