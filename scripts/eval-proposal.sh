#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Runs Part D's evaluation (real LLM, no row read, nothing written) in the running app container and keeps the JSON result in
# app/eval/results/. The holdout is measured once: it needs PROPOSAL_HOLDOUT=once, a clean tree, and no earlier result or claim.
# Usage: scripts/eval-proposal.sh [proposal-cases.json | proposal-holdout.json]
set -euo pipefail
cd "$(dirname "$0")/.."
cases=${1:-proposal-cases.json}
[[ $cases == proposal-cases.json || $cases == proposal-holdout.json ]] || { echo "Invalid cases file: $cases" >&2; exit 1; }
results=${PROPOSAL_RESULTS_DIR:-app/eval/results}
refuse() { echo "Refused: $1" >&2; exit 1; }
holdout=()
if [[ $cases == proposal-holdout.json ]]; then
  [[ ${PROPOSAL_HOLDOUT:-} == once ]] || refuse "the holdout runs once, on the frozen prompts. Set PROPOSAL_HOLDOUT=once if that is what you mean."
  # A .tmp left by a run that died counts: it read part of the set, so the set is no longer unseen.
  shopt -s nullglob
  earlier=("$results"/proposal-holdout-*)
  shopt -u nullglob
  if ((${#earlier[@]})); then
    last=$(basename "${earlier[-1]}")
    [[ ${PROPOSAL_HOLDOUT_RERUN:-} == "$last" ]] || refuse "$last already exists. A rerun needs PROPOSAL_HOLDOUT_RERUN=$last, and README must record the earlier run and that the set is no longer unseen."
  fi
  [[ -z $(git status --porcelain -- app/server/proposal-prompts.js app/server/proposal-repair.js app/server/proposal.js app/eval/proposal-score.js app/eval/proposal.js app/eval/proposal-holdout.json app/eval/proposal-catalogs.json app/eval/proposal-freeze.json) ]] \
    || refuse "commit the prompts, repairs, scorer and cases first, so the result can be tied to their text."
  holdout=(-e PROPOSAL_HOLDOUT=once)
fi
base="$results/$(basename "${cases/-cases/}" .json)-$(date +%F)"
# A result is evidence: a second run on one day gets its own file.
out="$base.json"; n=2
while [[ -e $out || -e $out.tmp ]]; do out="$base-$n.json"; n=$((n + 1)); done
docker compose exec -T -e DEMO_DATA=true "${holdout[@]}" app node eval/proposal.js "$cases" <app/examples/school-words.txt >"$out.tmp"
mv "$out.tmp" "$out"
echo "Result saved to $out" >&2
