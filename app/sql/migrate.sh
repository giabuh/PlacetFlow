#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# What the app-migrate container runs (app/compose.yml): base files, the demo's unless DEMO_DATA is false, then an
# organization's own files. A file here so scripts/test-sql-local.sh can run the real thing. to-chuc does not exist on a
# fresh clone, and an unmatched glob stays literal, so [ -e ] must skip it: a failure here stops the app from starting.
dir=${SQL_DIR:-/sql}
run() {
  for f in "$1"/*.sql; do
    [ -e "$f" ] || continue
    psql -v ON_ERROR_STOP=1 -q -f "$f" || exit 1
  done
}
run "$dir"
if [ "$DEMO_DATA" != false ]; then
  # The school's sample data is demo/*.sql; the enterprise's is demo/doanh-nghiep/*.sql (run is not recursive).
  if [ "${DEMO_ORG:-truong}" = doanh-nghiep ]; then run "$dir/demo/doanh-nghiep"; else run "$dir/demo"; fi
fi
run "$dir/to-chuc"
