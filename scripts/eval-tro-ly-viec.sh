#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Runs the assistant's routing evaluation (which prepared action a reviewer's sentence asks for; no data read, nothing prepared)
# in the running app container and keeps the JSON result in app/eval/results/. The holdout is measured once:
# TROLYVIEC_HOLDOUT=once, a clean tree, and no earlier holdout result in the folder or anywhere in the history.
# PLACETFLOW_STACK_DIR: the checkout whose stack is running (default: this one; set it when running from a git worktree).
# Usage: scripts/eval-tro-ly-viec.sh [tro-ly-viec-cases.json | tro-ly-viec-holdout.json] [--no-model]
#        LLM_PROVIDER=ollama scripts/eval-tro-ly-viec.sh   (the dev set on another provider; the result name carries it)
set -euo pipefail
cd "$(dirname "$0")/.."
results=${TROLYVIEC_RESULTS_DIR:-app/eval/results}
refuse() { echo "Refused: $1" >&2; exit 1; }
stack=${PLACETFLOW_STACK_DIR:-.}
compose() { docker compose --project-directory "$stack" "$@"; }
cases=${1:-tro-ly-viec-cases.json}
[[ $cases == tro-ly-viec-cases.json || $cases == tro-ly-viec-holdout.json ]] || refuse "unknown cases file: $cases"
flags=()
[[ ${2:-} == --no-model ]] && flags=(--no-model)
env=()
if [[ $cases == tro-ly-viec-holdout.json ]]; then
  [[ ${TROLYVIEC_HOLDOUT:-} == once ]] || refuse "the holdout runs once, on the finished code. Set TROLYVIEC_HOLDOUT=once if that is what you mean."
  shopt -s nullglob
  earlier=("$results"/tro-ly-viec-holdout-*)
  shopt -u nullglob
  past=$(git log --all --name-only --format= -- ':(glob)**/tro-ly-viec-holdout-*') || refuse "git cannot list the history, so earlier results cannot be ruled out."
  [[ ${#earlier[@]} -eq 0 && -z $past ]] || refuse "a holdout result already exists: the set is no longer unseen."
  dirty=$(git status --porcelain -- app/server app/eval ':(exclude)app/eval/results') || refuse "git status failed."
  [[ -z $dirty ]] || refuse "commit the code and the cases first, so the result can be tied to their text."
  [[ -z ${LLM_PROVIDER:-} ]] || refuse "LLM_PROVIDER is for the dev set only: unset it for the holdout."
  env=(-e TROLYVIEC_HOLDOUT=once)
fi
[[ -n ${LLM_PROVIDER:-} ]] && env+=(-e "LLM_PROVIDER=$LLM_PROVIDER")
mkdir -p "$results"
tag=${LLM_PROVIDER:+-$LLM_PROVIDER}
[[ ${#flags[@]} -gt 0 ]] && tag=-ma
base="$results/$(basename "${cases/-cases/}" .json)$tag-$(date +%F)"
out="$base.json"; n=2
while [[ -e $out || -e $out.tmp ]]; do out="$base-$n.json"; n=$((n + 1)); done
status=0
compose exec -T ${env[@]+"${env[@]}"} app node eval/tro-ly-viec.js "$cases" ${flags[@]+"${flags[@]}"} >"$out.tmp" || status=$?
((status == 0)) || { echo "The run failed (status $status); $out.tmp is kept and counts as the claim." >&2; exit "$status"; }
mv "$out.tmp" "$out"
echo "Result saved to $out" >&2
