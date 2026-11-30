#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Runs the screening evaluation (real rules + real LLM, read-only) and keeps the JSON result in app/eval/results/.
# Usage: scripts/eval-screening.sh [screening-cases.json | screening-holdout.json] [process]
set -euo pipefail
cd "$(dirname "$0")/.."
cases=${1:-screening-cases.json}
only=${2:-}
[[ $cases =~ ^[a-z-]+\.json$ ]] || { echo "Invalid cases file: $cases" >&2; exit 1; }
[[ -z $only || $only =~ ^[a-z-]+$ ]] || { echo "Invalid process: $only" >&2; exit 1; }
base="app/eval/results/$(basename "${cases/-cases/}" .json)${only:+-$only}-$(date +%F)"
# A result is evidence: a second run on one day gets its own file.
out="$base.json"; n=2
while [[ -e $out ]]; do out="$base-$n.json"; n=$((n + 1)); done
docker compose exec -T app node eval/screening.ts "$cases" ${only:+"$only"} >"$out.tmp"
mv "$out.tmp" "$out"
echo "Result saved to $out" >&2
