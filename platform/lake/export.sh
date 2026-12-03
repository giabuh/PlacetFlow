#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Every LAKE_EVERY, copies the closed business history of Postgres into Parquet files on SeaweedFS (bucket lake):
# s3://lake/<table>/year=YYYY/month=MM/data0.parquet. A run rewrites the same keys, so nothing is ever duplicated; an S3
# object appears only when its upload is complete, so a failed run leaves the previous files readable and the next
# cycle tries again.
. "$(dirname "$0")/common.sh"
EVERY=${LAKE_EVERY:-1h}
AFTER=${LAKE_AFTER_DAYS:-0}
echo "$EVERY" | grep -Eq '^[1-9][0-9]*[smhd]?$' || { echo "lake: LAKE_EVERY must be a number with an optional s, m, h or d (got '$EVERY')" >&2; exit 1; }
echo "$AFTER" | grep -Eq '^[0-9]+$' || { echo "lake: LAKE_AFTER_DAYS must be a whole number of days (got '$AFTER')" >&2; exit 1; }
[ -n "$PGPASSWORD" ] || { echo "lake: LAKE_DB_PASSWORD is empty; run scripts/init-env.sh, then restart so the migration gives the lake_reader role its password" >&2; exit 1; }

# name|source|date column: the decided spending ledger and the append-only document ledger with its seal events.
TABLES='so_chi_cu|tai_chinh.so_chi_cu|ngay
documents|api.documents|issued_at
document_events|api.document_events|at'

export_table() {
  { prelude; cat <<SQL
ATTACH '' AS pg (TYPE postgres, READ_ONLY);
COPY (SELECT *, year("$3"::DATE) AS year, month("$3"::DATE) AS month FROM pg.$2 WHERE "$3"::DATE <= current_date - $AFTER)
  TO 's3://$LAKE_BUCKET/$1' (FORMAT parquet, PARTITION_BY (year, month), OVERWRITE_OR_IGNORE, FILENAME_PATTERN 'data');
SQL
  } | duckdb -bail
}

ensure_bucket() {
  code=$(curl -s -o /dev/null -w '%{http_code}' -X PUT "http://storage:8333/$LAKE_BUCKET")
  [ "$code" = 200 ] || [ "$code" = 409 ] || { echo "lake: create bucket: HTTP $code" >&2; return 1; }
}

# Stop at once on docker stop (sleep runs in the background so the trap fires without waiting for it).
trap 'exit 0' TERM INT
while true; do
  ok=1
  ensure_bucket || ok=0
  if [ $ok = 1 ]; then
    echo "$TABLES" | while IFS='|' read -r name src col; do
      export_table "$name" "$src" "$col" || { echo "lake: $name failed" >&2; echo "$name" >> /tmp/lake-failed; }
    done
    [ ! -s /tmp/lake-failed ] || ok=0
    rm -f /tmp/lake-failed
  fi
  [ $ok = 1 ] && echo "lake: export done" || echo "lake: export failed, retrying in $EVERY" >&2
  sleep "$EVERY" &
  wait $!
done
