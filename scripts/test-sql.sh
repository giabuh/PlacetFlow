#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Runs every app/sql/tests/*.sql inside the postgres container. Each file wraps itself in BEGIN/ROLLBACK.
# The files are written for the school's data and for a ledger without decisions: a fresh installation (--truong) before anybody
# worked in it, as in CI. scripts/test-sql-local.sh needs no installation at all.
set -euo pipefail
cd "$(dirname "$0")/.."
ready=$(docker compose exec -T postgres psql -U postgres -Atc "SELECT (SELECT count(*) FROM api.students) > 0 AND NOT EXISTS (SELECT 1 FROM api.hop_den)" | tr -d '\r')
if [ "$ready" != t ]; then
  echo "This installation is not the school's, or somebody has decided a request in it: these tests need a fresh one. Run scripts/test-sql-local.sh instead." >&2
  exit 1
fi
for f in app/sql/tests/*.sql; do
  echo "== $f"
  docker compose exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 -q < "$f"
done
echo "SQL tests passed"
