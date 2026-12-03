# SPDX-License-Identifier: Apache-2.0
# Shared by export.sh and query.sh. The reader's credentials reach DuckDB through libpq's PG* variables, never through SQL text.
export PGHOST=postgres PGDATABASE=postgres PGUSER=lake_reader PGPASSWORD=${LAKE_DB_PASSWORD:-}
export LAKE_BUCKET=lake

# SeaweedFS S3 runs without its own identities (docker-compose.yml, storage), so the key pair is a placeholder DuckDB insists on.
prelude() {
  cat <<SQL
SET threads = 1;
SET memory_limit = '384MB';
SET TimeZone = 'UTC';
CREATE SECRET lake_s3 (TYPE s3, KEY_ID 'lake', SECRET 'lake', ENDPOINT 'storage:8333', URL_STYLE 'path', USE_SSL false);
SQL
}
