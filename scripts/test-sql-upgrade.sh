#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Upgrade test: a database made by the migrations of an older commit, with rows in it, takes the present migrations twice.
#   scripts/test-sql-upgrade.sh <old commit>
# It fails when a migration stops, a table is gone, a table has fewer rows than before, the second run changes a count, or a release
# from before the store kept dates is given one.
# test-sql-local.sh always starts empty, so it cannot see a function whose columns changed: that one needs a DROP FUNCTION first.
# Needs Docker. The old files are read from git and the working tree is left alone.
set -euo pipefail
cd "$(dirname "$0")/.."
OLD=$(git rev-parse --verify --quiet "${1:-}^{commit}") || { echo "Usage: scripts/test-sql-upgrade.sh <old commit>" >&2; exit 2; }
files() { git ls-tree --name-only "$OLD" "$1/" | grep '\.sql$' || true; }
[ -n "$(files app/sql)" ] || { echo "$1 has no app/sql/*.sql" >&2; exit 2; }

C=placetflow-sql-upgrade-$$
trap 'docker stop "$C" >/dev/null 2>&1 || true' EXIT
docker run -d --rm --name "$C" -e POSTGRES_HOST_AUTH_METHOD=trust pgvector/pgvector:pg17 >/dev/null
# Over TCP on purpose: the image's temporary init server listens on the unix socket only, then shuts down.
for _ in {1..120}; do docker exec "$C" pg_isready -q -h 127.0.0.1 && break; sleep 0.5; done
docker exec "$C" pg_isready -q -h 127.0.0.1 || { echo "PostgreSQL in $C did not become ready" >&2; exit 1; }
sql() { docker exec -i -e PGOPTIONS='-c client_min_messages=warning' "$C" psql -U postgres -v ON_ERROR_STOP=1 -qAt "$@"; }

# The Tier 1 roles and schema, as in test-sql-local.sh.
sql <<'SQL'
CREATE ROLE authenticator LOGIN NOINHERIT; CREATE ROLE anon NOLOGIN; CREATE ROLE app_user NOLOGIN; CREATE ROLE app_service NOLOGIN;
GRANT anon, app_user, app_service TO authenticator;
CREATE SCHEMA api;
GRANT USAGE ON SCHEMA api TO anon, app_user, app_service;
ALTER DEFAULT PRIVILEGES IN SCHEMA api GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA api GRANT USAGE ON SEQUENCES TO app_user;
SQL
# The sample enterprise fills most tables.
for f in $(files app/sql) $(files app/sql/demo/doanh-nghiep); do git show "$OLD:$f" | sql >/dev/null || { echo "old $f failed" >&2; exit 1; }; done
# Nothing in the sample has a released application of either kind.
sql <<'SQL'
INSERT INTO api.vai_tro (ma, ten) VALUES ('zz-nang-cap', 'Nhóm có trước khi nâng cấp');
DO $$ BEGIN
  IF to_regclass('api.studio_app') IS NULL THEN RETURN; END IF;
  INSERT INTO api.studio_app (id, owner, source, active) VALUES
    ('00000000-0000-4001-8000-000000000001', 'zz', '{"kind":"app","graph":{"process":{"name":"Có trước"}}}', 1),
    ('00000000-0000-4002-8000-000000000002', 'zz', '{"graph":{"process":{"name":"Loại cũ","starters":["zz-nang-cap"]}}}', 1);
  INSERT INTO api.studio_release (app_id, revision, source, definition, deployment, artifact, compiler)
    SELECT id, 1, source, 'pfapp-' || left(replace(id::text, '-', ''), 16) || ':1:x', 'zz-' || id, 'x', 'canvas/1' FROM api.studio_app WHERE owner = 'zz';
END $$;
-- Nor a register: one with rows, a reminder that names its group by code, and a row that waits.
DO $$ BEGIN
  IF to_regclass('api.register_notice') IS NULL THEN RETURN; END IF;
  INSERT INTO api.register_book (id, owner, name, fields, reader) VALUES ('00000000-0000-4003-8000-000000000001', 'zz', 'Có trước',
    '[{"name":"Đội","type":"text","required":true},{"name":"Hạn","type":"date","required":true}]', 'zz-nang-cap');
  INSERT INTO api.register_row (id, book, code, fields) SELECT ('00000000-0000-4004-8000-00000000000' || i)::uuid, '00000000-0000-4003-8000-000000000001', 'M' || i, '["zz-nang-cap","2020-01-01"]' FROM generate_series(1, 3) i;
  INSERT INTO api.register_rule (book, version, config, after_revision) VALUES ('00000000-0000-4003-8000-000000000001', 1, '{"due":1,"team":0}', 1);
  INSERT INTO api.register_notice (book, item, due, recipient) VALUES ('00000000-0000-4003-8000-000000000001', '00000000-0000-4004-8000-000000000001', '2020-01-01', 'zz-nang-cap');
END $$;
SQL

counts() { sql <<'SQL'
SELECT format('%I.%I', schemaname, tablename), (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', schemaname, tablename), true, true, '')))[1]
  FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1
SQL
}
migrate() { for f in app/sql/*.sql; do sql < "$f" >/dev/null || { echo "$f failed on a database from $OLD ($1 run)" >&2; exit 1; }; done; }
before=$(counts)
dated=$(sql -c "SELECT count(*) FROM information_schema.columns WHERE table_schema = 'api' AND table_name = 'studio_release' AND column_name = 'published_at'")
migrate first; first=$(counts)
migrate second; second=$(counts)
# New tables and new seed rows are fine. Anything lost is not.
awk -F'|' 'NR == FNR { now[$1] = $2; next }
  !($1 in now) { print "table gone: " $1; bad = 1; next }
  now[$1] + 0 < $2 + 0 { print $1 ": " $2 " rows before, " now[$1] " after"; bad = 1 }
  END { exit bad }' <(echo "$first") <(echo "$before") >&2
[ "$first" = "$second" ] || { echo "the second run changed row counts:" >&2; diff <(echo "$first") <(echo "$second") >&2 || true; exit 1; }
[ "$dated" = 1 ] || [ "$(sql -c "SELECT count(*) FROM api.studio_release WHERE published_at IS NOT NULL")" = 0 ] || { echo "old releases were given a date" >&2; exit 1; }
# A row that waited for a group before the upgrade still does.
[ "$(sql -c "SELECT count(*) FROM api.register_notice WHERE recipient = 'zz-nang-cap'")" = "$(sql -c "SELECT count(*) FROM api.register_notices('{zz-nang-cap}')")" ] || { echo "a due register row is no longer told" >&2; exit 1; }
# A group that could read a register before the upgrade still can, and no other.
[ "$(sql -c "SELECT count(*) FROM api.register_book WHERE owner = 'zz' AND (readers <> '{zz-nang-cap}' OR reader IS NOT NULL)")" = 0 ] || { echo "a register lost or gained a group that reads it" >&2; exit 1; }
echo "Upgrade from $(git rev-parse --short "$OLD") passed: $(echo "$before" | wc -l) tables with $(echo "$before" | awk -F'|' '{ n += $2 } END { print n }') rows kept, $(echo "$second" | wc -l) tables now"
