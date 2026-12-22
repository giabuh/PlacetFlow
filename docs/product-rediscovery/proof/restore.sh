#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Source only from studio.sh or registers.sh, after writers have stopped.
# Compare all stored rows, including engine resource bytes, plus sequences and constraints.
snapshot() {
  docker exec -i "$pg" psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d "$1" <<'SQL' | sha256sum
set timezone='UTC';
select format('select %L, count(*) from %I.%I',schemaname||'.'||tablename,schemaname,tablename)
  from pg_tables where schemaname in ('api','public') order by schemaname,tablename
\gexec
select format('select to_jsonb(t)::text from %I.%I t order by to_jsonb(t)::text collate "C"',schemaname,tablename)
  from pg_tables where schemaname in ('api','public') order by schemaname,tablename
\gexec
select schemaname,sequencename,last_value from pg_sequences where schemaname in ('api','public') order by 1,2;
select conrelid::regclass,conname,convalidated,pg_get_constraintdef(oid)
  from pg_constraint where connamespace in ('api'::regnamespace,'public'::regnamespace)
  order by conrelid::regclass::text,conname;
SQL
}

restore_database() {
  local original restored
  original=$(snapshot postgres)
  docker exec "$pg" createdb -U postgres -T template0 recovered
  docker exec "$pg" pg_dump -U postgres -Fc postgres |
    docker exec -i "$pg" pg_restore -U postgres --exit-on-error -d recovered
  restored=$(snapshot recovered)
  [[ "$original" == "$restored" ]] || { echo 'Restored data mismatch' >&2; return 1; }
  echo 'Recovered rows, stored bytes, sequence values and relationship constraints match.'
}
