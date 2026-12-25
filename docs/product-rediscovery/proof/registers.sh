#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Isolated application test. Do not use a running installation.
set -euo pipefail
cd "$(dirname "$0")/../../.."
umask 077
dir=$(mktemp -d)
export STUDIO_TEST_DIR="$dir"
net="pfregister-${dir##*.}"
pw=$(openssl rand -hex 20)
docker network create "$net" >/dev/null
cleanup() {
  for id in "${rest:-}" "${flow:-}" "${pg:-}"; do
    if [[ -n "$id" ]]; then docker rm -fv "$id" >/dev/null || true; fi
  done
  docker network rm "$net" >/dev/null || true
  rm -f "$dir"/{pw,engine,db}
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
grant usage on schema api to app_service;
create table api.vai_tro(ma text primary key, ten text default 'Test');
insert into api.vai_tro(ma) values ('ctsv'), ('phong-a'),('sinh-vien');
grant select on api.vai_tro to app_service;
create table api.ns_don_vi(ma_dv text primary key, ten text, nhom_truong text);
create table api.ns_can_bo(ma_cb text primary key, ho_ten text, don_vi text, chuc_vu text);
grant select,insert,update on api.ns_don_vi,api.ns_can_bo to app_service;
insert into api.vai_tro(ma) values ('tp-kho');
insert into api.ns_don_vi values ('kho','Phòng Kho','tp-kho'),('khac','Phòng khác',null);
insert into api.ns_can_bo values ('tp-kho','Phúc','kho','Trưởng phòng'),('an','An','kho','Thủ kho');
SQL
for _ in 1 2; do
  docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/028_plugin.sql
  docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/029_plugin_catalog.sql
  docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/038_registers.sql
  docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/043_register_retirement.sql
  docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/044_register_automation.sql
  docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/045_register_template.sql
  docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/048_register_link.sql
  docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/050_register_care.sql
  docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/054_register_unit.sql
  docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <app/sql/055_register_early.sql
done
docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
insert into api.plugin(id,version,manifest,installed_by) values('maintenance','1.0.0','{}','admin');
SQL
rest=$(docker run -d --rm --network "$net" -p 127.0.0.1::3000 -e PGRST_DB_URI="postgres://postgres:$pw@db/postgres" -e PGRST_DB_SCHEMAS=api -e PGRST_DB_ANON_ROLE=app_service postgrest/postgrest:v12.2.3)
docker port "$rest" 3000 >"$dir/db"
node docs/product-rediscovery/proof/registers.mts
# Exercise a fresh process after three days of downtime in the disposable database.
docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
update api.register_rule set activated_at=now()-interval '3 days';
SQL
for round in 1 2; do node docs/product-rediscovery/proof/register-restart.mts; done
docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
do $$begin
  assert (select count(*) from api.register_run where origin='schedule' and actor='scheduler'
    and day=(now() at time zone 'Asia/Ho_Chi_Minh')::date)=2;
  assert (select count(distinct origin) from api.register_run)=8;
  assert (select count(*) from api.register_notice)=3;
  assert (select count(*) from api.register_notices(array['sinh-vien']) where code='D')=1;
  assert (select count(*) from api.register_notices(array['ctsv']) where code='D')=0;
  assert exists(select from api.register_run where origin='schedule' and result->>'created'='1' and items::text like '%created%');
  assert not has_table_privilege('app_user','api.register_row','SELECT');
  assert not has_function_privilege('app_user','api.register_apply(uuid,int,text,text,jsonb,text,text[])','EXECUTE');
  assert not has_table_privilege('app_service','api.register_row','UPDATE');
  assert (select count(*) from api.register_change where actor='ctsv' and action='edit')=2;
  assert (select count(*) from api.register_change where action='approve-retirement' and actor='admin'
    and details->>'after'='Đã ngừng sử dụng' and details->>'reason'='Hết hạn')=1;
end$$;
SQL
source docs/product-rediscovery/proof/restore.sh
source docs/product-rediscovery/proof/backup-drill.sh
if [[ ${BACKUP_DRILL:-0} == 1 ]]; then backup_drill equipment; fi
restore_database
docker stop "$rest" >/dev/null
rest=$(docker run -d --rm --network "$net" -p 127.0.0.1::3000 -e PGRST_DB_URI="postgres://postgres:$pw@db/recovered" -e PGRST_DB_SCHEMAS=api -e PGRST_DB_ANON_ROLE=app_service postgrest/postgrest:v12.2.3)
docker port "$rest" 3000 >"$dir/db"
for round in {1..30}; do
  if curl -fsS "http://$(cat "$dir/db")/register_book?limit=1" >/dev/null 2>&1; then break; fi
  sleep 1
done
node docs/product-rediscovery/proof/register-restart.mts --recovered
