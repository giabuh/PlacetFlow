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
  # The enterprise's sample data is demo/doanh-nghiep/*.sql and the default; the school's is demo/*.sql (run is not recursive).
  if [ "$DEMO_ORG" = truong ]; then
    run "$dir/demo"
  else
    # A school demo installed while the school was the default has no DEMO_ORG in its .env: stop rather than load a
    # second organization on top of its data.
    if [ -z "$DEMO_ORG" ] && [ "$(psql -tAq -c 'SELECT EXISTS (SELECT 1 FROM dao_tao.sinh_vien)')" = t ]; then
      echo "Cơ sở dữ liệu đang chứa demo trường học, mà mặc định nay là doanh nghiệp mẫu: thêm DEMO_ORG=truong vào .env (docs/guides/UPGRADING.md)." >&2
      exit 1
    fi
    run "$dir/demo/doanh-nghiep"
  fi
fi
run "$dir/to-chuc"
