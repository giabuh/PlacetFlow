#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Isolated application test. Do not use a running installation.
set -euo pipefail
cd "$(dirname "$0")/../../.."
umask 077
dir=$(mktemp -d)
export STUDIO_TEST_DIR="$dir"
net="pfstudio-${dir##*.}"
pw=$(openssl rand -hex 20)
docker network create "$net" >/dev/null
cleanup() {
  for id in "${rest:-}" "${flow:-}" "${pg:-}"; do
    if [[ -n "$id" ]]; then docker rm -fv "$id" >/dev/null || true; fi
  done
  docker network rm "$net" >/dev/null || true
  rm -f "$dir"/{pw,engine,db,tasks}
  rmdir "$dir"
}
trap cleanup EXIT
pg=$(docker run -d --rm --network "$net" --network-alias db -e POSTGRES_PASSWORD="$pw" pgvector/pgvector:pg17)
for _ in {1..90}; do
  if docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
create schema api;
create role anon;
create role app_user;
create role app_service;
grant usage on schema api to app_service, app_user;
create table api.vai_tro(ma text, ten text default 'Test');
insert into api.vai_tro(ma) values ('ctsv'), ('phong-a'),('sinh-vien'),('team-a'),('team-b');
grant select on api.vai_tro to app_service;
SQL
docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/035_studio.sql
docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/036_studio_forms.sql
docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/037_studio_releases.sql
for round in 1 2; do docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/039_studio_guest.sql; done
for round in 1 2; do docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/040_studio_access.sql; done
docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/041_studio_tracking.sql
docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/042_studio_accounting.sql
for round in 1 2; do docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/047_studio_generic.sql; done
docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/001_app.sql
docker exec "$pg" psql -v ON_ERROR_STOP=1 -U postgres -c 'grant select on api.requests to app_user'
for round in 1 2; do docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/046_requests_owner_time.sql; done
rest=$(docker run -d --rm --network "$net" -p 127.0.0.1::3000 -e PGRST_DB_URI="postgres://postgres:$pw@db/postgres" -e PGRST_DB_SCHEMAS=api -e PGRST_JWT_SECRET="$pw" -e PGRST_DB_ANON_ROLE=app_service postgrest/postgrest:v12.2.3)
start_engine() {
  docker run -d --rm --network "$net" -p 127.0.0.1::8080 -e FLOWABLE_REST_APP_ADMIN_USER_ID=probe -e FLOWABLE_REST_APP_ADMIN_PASSWORD="$pw" -e FLOWABLE_REST_APP_CREATE_DEMO_DEFINITIONS=false -e "SPRING_DATASOURCE_URL=jdbc:postgresql://db:5432/$1" -e SPRING_DATASOURCE_USERNAME=postgres -e SPRING_DATASOURCE_PASSWORD="$pw" -e SPRING_DATASOURCE_DRIVER_CLASS_NAME=org.postgresql.Driver flowable/flowable-rest:7.1.0
}
flow=$(start_engine postgres)
echo "$pw" >"$dir/pw"
docker port "$flow" 8080 >"$dir/engine"
docker port "$rest" 3000 >"$dir/db"
node docs/product-rediscovery/proof/studio.mts
node docs/product-rediscovery/proof/restored-tasks.mts save
docker stop "$flow" >/dev/null
flow=''
source docs/product-rediscovery/proof/restore.sh
source docs/product-rediscovery/proof/backup-drill.sh
if [[ ${BACKUP_DRILL:-0} == 1 ]]; then backup_drill studio; fi
restore_database
docker exec "$pg" psql -v ON_ERROR_STOP=1 -U postgres -d recovered -c '
  select count(*) as releases, sum(octet_length(artifact)) as stored_bytes from api.studio_release;
  select count(*) as engine_resources from act_ge_bytearray where deployment_id_ is not null;'
flow=$(start_engine recovered)
docker port "$flow" 8080 >"$dir/engine"
node docs/product-rediscovery/proof/restored-tasks.mts verify
