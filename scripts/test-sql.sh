#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Runs every app/sql/tests/*.sql inside the postgres container. Each file wraps itself in BEGIN/ROLLBACK.
set -euo pipefail
cd "$(dirname "$0")/.."
for f in app/sql/tests/*.sql; do
  echo "== $f"
  docker compose exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 -q < "$f"
done
echo "SQL tests passed"
