#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
out="$temp/author"
node scripts/plugin-sdk.mts "$out"
if node scripts/plugin-sdk.mts "$out" >"$temp/overwrite" 2>&1; then exit 1; fi
grep -q EEXIST "$temp/overwrite"
node --test "$out/logic.test.mts"
node scripts/plugin-kiem.mts "$out/plugin.json"
exercise() {
  node scripts/plugin-thu.mts "$out/plugin.json" --port 0 --timeout 8000 "$@"
}
exercise --operation nextDate --input '{"lastDate":"2028-02-28"}' --config interval=1 >"$temp/next"
grep -q '"deadline": "2028-02-29"' "$temp/next"
exercise --operation classify --input '{"deadline":"2028-02-29","asOf":"2028-02-29"}' >"$temp/due"
grep -q '"port": "due"' "$temp/due"
exercise --operation classify --input '{"deadline":"2028-02-29","asOf":"2028-02-20"}' >"$temp/later"
grep -q '"remaining": 9' "$temp/later"
if exercise --operation nextDate --input '{"lastDate":"2027-02-29"}' --config interval=1 >"$temp/rejected" 2>&1; then exit 1; fi
grep -q 'Invalid date' "$temp/rejected"
echo 'Clean SDK worker, refusal to overwrite, both operations, three ports and failure reporting passed.'
