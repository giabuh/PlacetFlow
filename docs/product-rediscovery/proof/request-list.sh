#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Only the disposable database created here receives SQL. No host ports or existing data.
set -euo pipefail
cd "$(dirname "$0")/../../.."
db=$(docker run --rm -d --network none --tmpfs /var/lib/postgresql/data:rw,size=512m \
  -e POSTGRES_HOST_AUTH_METHOD=trust pgvector/pgvector:pg17)
trap 'docker rm -f "$db" >/dev/null' EXIT
for i in {1..60}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 0.5
done
{
  cat <<'SQL'
SELECT version();
CREATE ROLE app_user;
CREATE ROLE app_service;
CREATE SCHEMA api;
GRANT USAGE ON SCHEMA api TO app_user;
SQL
  cat app/sql/001_app.sql
  cat <<'SQL'
GRANT SELECT ON api.requests TO app_user;
INSERT INTO api.requests(owner,process_instance_id,process_key,title,created_at)
SELECT 'u'||(i%1000), i::text, 'enroll','Enrollment '||i, now()-i*interval '1 second'
FROM generate_series(1,200000) AS i;
ANALYZE api.requests;
SET request.jwt.claims = '{"preferred_username":"u42"}';
SQL
  for variant in baseline candidate; do
    if [[ $variant == candidate ]]; then
      cat app/sql/046_requests_owner_time.sql
      echo "SELECT pg_size_pretty(pg_relation_size('api.requests_owner_time'));"
    fi
    echo 'SET ROLE app_user;'
    echo "SELECT count(*),bool_and(owner='u42'),min(id),max(id) FROM (SELECT * FROM api.requests ORDER BY created_at DESC LIMIT 50) s;"
    for i in {1..6}; do
      echo 'EXPLAIN (ANALYZE,BUFFERS,TIMING OFF) SELECT * FROM api.requests ORDER BY created_at DESC LIMIT 50;'
    done
    echo 'RESET ROLE;'
  done
} | docker exec -i "$db" psql -X -U postgres -v ON_ERROR_STOP=1
