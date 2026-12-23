#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# SQL tests without the compose stack: a throwaway PostgreSQL with the Tier 1 roles, the app migrations run twice, then
# app/sql/tests/*.sql, then a clean database (no demo data) with app/sql/tests-sach/*.sql, then an enterprise
# demo database (demo/doanh-nghiep/) with app/sql/tests-doanh-nghiep/*.sql. Two backends, chosen by what this machine has:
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
  # The real entrypoint of app-migrate, on a copy of the folder so that a to-chuc file can be added.
  COPY=$D/sql; cp -r app/sql "$COPY"
  migrate() { SQL_DIR=$COPY DEMO_DATA=false PGDATABASE=sach sh "$COPY/migrate.sh"; }
  migrate_demo() { SQL_DIR=$COPY DEMO_DATA=true DEMO_ORG=$2 PGDATABASE=$1 sh "$COPY/migrate.sh"; }
  to_chuc() { mkdir -p "$COPY/to-chuc"; cat > "$COPY/to-chuc/$1"; }
else
  C=placetflow-sql-test-$$
  trap 'docker rm -fv "$C" >/dev/null 2>&1 || true' EXIT
  docker run -d --rm --name "$C" -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1::5432 pgvector/pgvector:pg17 >/dev/null
  # Over TCP on purpose: the image's temporary init server listens on the unix socket only, then shuts down.
  for _ in {1..120}; do docker exec "$C" pg_isready -q -h 127.0.0.1 && break; sleep 0.5; done
  docker exec "$C" pg_isready -q -h 127.0.0.1 || { echo "PostgreSQL in $C did not become ready" >&2; exit 1; }
  ADDR=$(docker port "$C" 5432/tcp)
  export PGHOST=127.0.0.1 PGPORT=${ADDR##*:} PGUSER=postgres PSQL="docker exec -i $C psql -U postgres"
  # The real entrypoint of app-migrate, on a copy of the folder so that a to-chuc file can be added.
  docker cp app/sql "$C:/sql" >/dev/null
  migrate() { docker exec -e DEMO_DATA=false -e PGUSER=postgres -e PGDATABASE=sach "$C" sh /sql/migrate.sh; }
  migrate_demo() { docker exec -e DEMO_DATA=true -e "DEMO_ORG=$2" -e PGUSER=postgres -e PGDATABASE="$1" "$C" sh /sql/migrate.sh; }
  to_chuc() { docker exec -i "$C" sh -c "mkdir -p /sql/to-chuc && cat > /sql/to-chuc/$1"; }
fi

P="$PSQL -v ON_ERROR_STOP=1 -q"
# The Tier 1 roles are cluster-wide; each database gets its own api schema with the same grants.
api_schema() {
  $1 <<'SQL'
CREATE SCHEMA api;
GRANT USAGE ON SCHEMA api TO anon, app_user, app_service;
ALTER DEFAULT PRIVILEGES IN SCHEMA api GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA api GRANT USAGE ON SEQUENCES TO app_user;
SQL
}
$P <<'SQL'
CREATE ROLE authenticator LOGIN NOINHERIT; CREATE ROLE anon NOLOGIN; CREATE ROLE app_user NOLOGIN; CREATE ROLE app_service NOLOGIN;
GRANT anon, app_user, app_service TO authenticator;
SQL
api_schema "$P"
# The demo sample data runs after all migrations; the tests in app/sql/tests rely on it.
for pass in 1 2; do for f in app/sql/*.sql app/sql/demo/*.sql; do $P < "$f" >/dev/null; done; done
# A start after rows of the newest kinds exist: no older file may narrow the kind lists again (an earlier one did once).
$P -c "INSERT INTO ekg.node (key, kind, scope, valid_from) VALUES ('Policy:rerun', 'Policy', 'org', now()), ('Clause:rerun:Điều 1', 'Clause', 'org', now());
  INSERT INTO ekg.edge (src, dst, kind, valid_from) VALUES ('Policy:rerun', 'Clause:rerun:Điều 1', 'hasClause', now()), ('Clause:rerun:Điều 1', 'Rule:rerun', 'enforcedBy', now())"
for f in app/sql/*.sql app/sql/demo/*.sql; do $P < "$f" >/dev/null || { echo "rerun failed at $f" >&2; exit 1; }; done
$P -c "DELETE FROM ekg.edge WHERE src LIKE '%:rerun%'; DELETE FROM ekg.node WHERE key LIKE '%:rerun%'"
for f in app/sql/tests/*.sql; do echo "== $f"; $P < "$f" >/dev/null; done
# A clean database: the migrations alone, no demo files.
$P -c 'CREATE DATABASE sach'
api_schema "$P -d sach"
for pass in 1 2; do for f in app/sql/*.sql; do $P -d sach < "$f" >/dev/null; done; done
for f in app/sql/tests-sach/*.sql; do echo "== $f"; $P -d sach < "$f" >/dev/null; done
# The enterprise demo database: the migrations, then demo/doanh-nghiep/ (DEMO_ORG=doanh-nghiep), twice.
$P -c 'CREATE DATABASE doanh'
api_schema "$P -d doanh"
for pass in 1 2; do for f in app/sql/*.sql app/sql/demo/doanh-nghiep/*.sql; do $P -d doanh < "$f" >/dev/null; done; done
for f in app/sql/tests-doanh-nghiep/*.sql; do echo "== $f"; $P -d doanh < "$f" >/dev/null; done
same() { [ "$2" = "$3" ] || { echo "$1: expected '$2', got '$3'" >&2; exit 1; }; }
q() { $P -d "$1" -Atc "$2"; }
# Labels survive a rerun when someone changed them, and follow the release when nobody did (spec §4.2). The cases: a role the
# organization added; a seeded label it changed; the same on a row from before the markers (the upgrade of a deployment that
# had already imported "Hội đồng quản trị"); a seeded label nobody changed, whose seed text has moved on.
q sach "INSERT INTO api.vai_tro (ma, ten) VALUES ('tp-giu-lai', 'Giữ lại')" >/dev/null
q sach "UPDATE api.vai_tro SET ten = 'Hội đồng quản trị' WHERE ma = 'ban-giam-doc'" >/dev/null
q sach "UPDATE api.vai_tro SET ten = 'Nhân sự công ty', ten_mau = NULL, phong_ban_mau = NULL WHERE ma = 'nhan-vien'" >/dev/null
q sach "UPDATE api.vai_tro SET ten = 'Tên cũ', ten_mau = 'Tên cũ' WHERE ma = 'quan-tri-quy-trinh'" >/dev/null
q sach "UPDATE api.nguon_du_lieu SET nhan = 'Nhãn riêng' WHERE view = 'can_bo'" >/dev/null
q sach "UPDATE api.nguon_du_lieu SET nhan = 'Nhãn cũ', nhan_mau = 'Nhãn cũ', cot = '{}' WHERE view = 'dinh_muc_con_lai'" >/dev/null
# The entrypoint, with no to-chuc folder as on a fresh clone: it must exit 0 or the app never starts.
migrate >/dev/null
same "a role added by the organization" 'Giữ lại' "$(q sach "SELECT ten FROM api.vai_tro WHERE ma = 'tp-giu-lai'")"
same "a changed label" 'Hội đồng quản trị' "$(q sach "SELECT ten FROM api.vai_tro WHERE ma = 'ban-giam-doc'")"
same "a label changed before the markers existed" 'Nhân sự công ty' "$(q sach "SELECT ten FROM api.vai_tro WHERE ma = 'nhan-vien'")"
same "an unchanged label follows the release" 'Quản trị quy trình (tải BPMN/DMN)' "$(q sach "SELECT ten FROM api.vai_tro WHERE ma = 'quan-tri-quy-trinh'")"
same "a changed source label" 'Nhãn riêng' "$(q sach "SELECT nhan FROM api.nguon_du_lieu WHERE view = 'can_bo'")"
same "an unchanged source label follows the release" 'Định mức ngân sách còn lại' "$(q sach "SELECT nhan FROM api.nguon_du_lieu WHERE view = 'dinh_muc_con_lai'")"
same "cot is always the code's" 5 "$(q sach "SELECT count(*) FROM api.nguon_du_lieu n, jsonb_each(n.cot) WHERE n.view = 'dinh_muc_con_lai'")"
# A demo database: demo/002 follows the same rule, demo/003 always rewrites the sources the prompt reads.
q postgres "UPDATE api.vai_tro SET ten = 'Tên cũ', ten_mau = 'Tên cũ' WHERE ma = 'tp-hcth'" >/dev/null
q postgres "UPDATE api.vai_tro SET ten = 'Trưởng phòng riêng' WHERE ma = 'tp-qtvt'" >/dev/null
q postgres "UPDATE api.nguon_du_lieu SET nhan = 'Sửa tay' WHERE view = 'students'" >/dev/null
for f in app/sql/*.sql app/sql/demo/*.sql; do $P < "$f" >/dev/null; done
same "demo/002 follows an unchanged label" 'Trưởng phòng Hành chính - Tổng hợp' "$(q postgres "SELECT ten FROM api.vai_tro WHERE ma = 'tp-hcth'")"
same "demo/002 keeps a changed label" 'Trưởng phòng riêng' "$(q postgres "SELECT ten FROM api.vai_tro WHERE ma = 'tp-qtvt'")"
same "demo/003 overwrites what the prompt reads" 'Hồ sơ sinh viên' "$(q postgres "SELECT nhan FROM api.nguon_du_lieu WHERE view = 'students'")"
# The enterprise is the default demo: a school database whose .env never named DEMO_ORG stops the entrypoint instead of
# getting a second organization; named, it runs; the enterprise database runs with DEMO_ORG unset.
if migrate_demo postgres "" >/dev/null 2>&1; then echo "a school database with DEMO_ORG unset must stop app-migrate" >&2; exit 1; fi
migrate_demo postgres truong >/dev/null
migrate_demo doanh "" >/dev/null
same "the school database got no enterprise silo" f "$(q postgres "SELECT to_regnamespace('mua_hang') IS NOT NULL")"
# An organization's own source, written from the guide's template, loaded last on any deployment.
to_chuc 900_kho.sql <<'SQL'
CREATE OR REPLACE VIEW api.kho_rieng AS SELECT 'a'::text AS ma, 1 AS so_luong;
INSERT INTO api.nguon_du_lieu (view, nhan, phong_ban, cot) VALUES ('kho_rieng', 'Kho', 'Kho vận',
  '{"ma": {"nhan": "Mã", "kieu": "text", "thu_tu": 1}, "so_luong": {"nhan": "Số lượng", "kieu": "number", "thu_tu": 2}}')
ON CONFLICT (view) DO UPDATE SET cot = excluded.cot;
REVOKE ALL ON api.kho_rieng FROM app_user, anon;
GRANT SELECT ON api.kho_rieng TO app_service;
NOTIFY pgrst, 'reload schema';
SQL
migrate >/dev/null
same "the to-chuc folder is loaded" 4 "$(q sach "SELECT count(*) FROM api.nguon_du_lieu")"
same "app_user cannot read a to-chuc view" f "$(q sach "SELECT has_table_privilege('app_user', 'api.kho_rieng', 'SELECT')")"
same "anon cannot read a to-chuc view" f "$(q sach "SELECT has_table_privilege('anon', 'api.kho_rieng', 'SELECT')")"
same "app_service reads a to-chuc view" t "$(q sach "SELECT has_table_privilege('app_service', 'api.kho_rieng', 'SELECT')")"
echo "SQL tests passed"
if [ "${1:-}" = --then ]; then shift; "$@"; fi
