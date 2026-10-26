#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Runs the screening evaluation (real rules + real LLM, read-only) and keeps the JSON result in app/eval/results/.
set -euo pipefail
cd "$(dirname "$0")/.."
out="app/eval/results/screening-$(date +%F).json"
docker compose exec -T app node eval/screening.js >"$out.tmp"
mv "$out.tmp" "$out"
echo "Result saved to $out" >&2
