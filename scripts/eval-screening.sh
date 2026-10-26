#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Runs the screening evaluation (real rules + real LLM, read-only) and keeps the JSON result in app/eval/results/.
# Usage: scripts/eval-screening.sh [screening-cases.json | screening-holdout.json]
set -euo pipefail
cd "$(dirname "$0")/.."
cases=${1:-screening-cases.json}
[[ $cases =~ ^[a-z-]+\.json$ ]] || { echo "Invalid cases file: $cases" >&2; exit 1; }
out="app/eval/results/$(basename "${cases/-cases/}" .json)-$(date +%F).json"
docker compose exec -T app node eval/screening.js "$cases" >"$out.tmp"
mv "$out.tmp" "$out"
echo "Result saved to $out" >&2
