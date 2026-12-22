#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Run from the repository root. No installation, network service or real credentials required.
set -euo pipefail
demo=$(mktemp -d)
trap 'rm -rf "$demo"' EXIT
cp plugins/mau-node/main.mts docs/product-rediscovery/proof/canvas/logic.mts "$demo/"
cp app/server/plugins/__tests__/fixtures/training-tools.json "$demo/plugin.json"
node scripts/plugin-kiem.mts "$demo/plugin.json"
run_operation() {
  node scripts/plugin-thu.mts "$demo/plugin.json" --port 0 --operation "$1" --config "$2" --input "$3"
}
run_operation checkCode format=mixed '{"code":" hv01 "}' | tee "$demo/valid"
grep -q '"port": "valid"' "$demo/valid"
grep -q '"normalized": "HV01"' "$demo/valid"
run_operation checkCode format=digits '{"code":"hv01"}' | tee "$demo/invalid"
grep -q '"port": "invalid"' "$demo/invalid"
run_operation estimate price=150000 '{"sessions":2}' | tee "$demo/estimate"
grep -q '"fee": 300000' "$demo/estimate"
if run_operation missing format=mixed '{}' >"$demo/missing" 2>&1; then exit 1; fi
grep -q -- '--operation' "$demo/missing"
