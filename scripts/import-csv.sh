#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Loads a CSV file into a platform table (header row = column names). Rows with an existing primary key are updated.
# Usage: scripts/import-csv.sh dt_sinh_vien app/data/students-sample.csv
set -euo pipefail
cd "$(dirname "$0")/.."
table=${1:?usage: $0 <table> <file.csv>}
file=${2:?usage: $0 <table> <file.csv>}
[[ $table =~ ^[a-z_]+$ ]] || { echo "Invalid table name: $table (only a-z and _)" >&2; exit 1; }
[ -f "$file" ] || { echo "No such file: $file" >&2; exit 1; }
set -a; . ./.env; set +a

BASE=${PLACETFLOW_URL:-${PUBLIC_URL:-http://localhost:${GATEWAY_PORT:-9080}}}
# A wrong address used to end the script with no word (curl -f under set -e), or reach another stack on 9080.
[ "$(curl -s -o /dev/null --connect-timeout 5 -w '%{http_code}' "$BASE/auth/realms/placetflow")" = 200 ] || {
  echo "Không gọi được PlacetFlow ở $BASE: đặt PLACETFLOW_URL (hoặc PUBLIC_URL) trong .env thành địa chỉ cổng, ví dụ http://localhost:9080." >&2; exit 1; }
token=$(curl -sf "$BASE/auth/realms/placetflow/protocol/openid-connect/token" \
  -d grant_type=client_credentials -d client_id=placetflow-bff \
  --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token) \
  || { echo "Could not get a service token from Keycloak" >&2; exit 1; }

out=$(mktemp); trap 'rm -f "$out"' EXIT
code=$(curl -s -o "$out" -w '%{http_code}' -X POST "$BASE/data/$table" \
  -H "Authorization: Bearer $token" -H 'Content-Type: text/csv' \
  -H 'Prefer: resolution=merge-duplicates,return=minimal' --data-binary "@$file") \
  || { echo "Could not reach the gateway" >&2; exit 1; }
if [ "$code" -ge 300 ]; then
  echo "Import failed (HTTP $code): $(cat "$out")" >&2; exit 1
fi
# shortcut: counts lines, so a quoted field containing a newline is over-counted; fine for the sample data.
echo "Imported $(( $(grep -c . "$file") - 1 )) rows into $table"
