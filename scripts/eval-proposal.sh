#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Runs Part D's evaluation (real LLM, no row read, nothing written) in the running app container and keeps the JSON result in
# app/eval/results/. The holdout is measured once: it needs PROPOSAL_HOLDOUT=once, a clean tree, and no earlier result or claim,
# in the folder or anywhere in the history. The runner's own refusals are asked first (--check), so a stopped stack, another model
# or code that is not the frozen code cost nothing: the result file is claimed only after they pass.
# Usage: scripts/eval-proposal.sh [proposal-cases.json | proposal-holdout.json]
#        LLM_PROVIDER=ollama scripts/eval-proposal.sh   (the dev set on another provider; the result name carries it)
set -euo pipefail
cd "$(dirname "$0")/.."
cases=${1:-proposal-cases.json}
[[ $cases == proposal-cases.json || $cases == proposal-holdout.json ]] || { echo "Invalid cases file: $cases" >&2; exit 1; }
results=${PROPOSAL_RESULTS_DIR:-app/eval/results}
refuse() { echo "Refused: $1" >&2; exit 1; }
date=$(date +%F)
provider=()
if [[ -n ${LLM_PROVIDER:-} ]]; then
  # The holdout runs once on the model the runner names; another provider is a dev measurement only.
  [[ $cases == proposal-cases.json ]] || refuse "LLM_PROVIDER is for the dev set only: unset it for the holdout."
  provider=(-e "LLM_PROVIDER=$LLM_PROVIDER")
fi
holdout=()
if [[ $cases == proposal-holdout.json ]]; then
  [[ ${PROPOSAL_HOLDOUT:-} == once ]] || refuse "the holdout runs once, on the frozen prompts. Set PROPOSAL_HOLDOUT=once if that is what you mean."
  # A .tmp left by a run that died counts: it read part of the set, so the set is no longer unseen. So does a result that was
  # renamed, removed or kept in another folder, as long as git has ever held it.
  shopt -s nullglob
  earlier=("$results"/proposal-holdout-*)
  shopt -u nullglob
  past=$(git log --all --name-only --format= -- ':(glob)**/proposal-holdout-*') || refuse "git cannot list the history, so earlier holdout results cannot be ruled out."
  names=$( { for f in ${earlier[@]+"${earlier[@]}"}; do basename "$f"; done; [[ -z $past ]] || while IFS= read -r f; do basename "$f"; done <<<"$past"; } | sort -u)
  if [[ -n $names ]]; then
    last=$(tail -n 1 <<<"$names")
    [[ ${PROPOSAL_HOLDOUT_RERUN:-} == "$last" ]] || refuse "$last already exists. A rerun needs PROPOSAL_HOLDOUT_RERUN=$last, and docs/AI_EVALUATION.md must record the earlier run and that the set is no longer unseen."
  fi
  dirty=$(git status --porcelain -- app/server app/eval ':(exclude)app/eval/results') || refuse "git status failed, so the tree cannot be shown clean."
  [[ -z $dirty ]] || refuse "commit the prompts, repairs, scorer and cases first, so the result can be tied to their text."
  holdout=(-e PROPOSAL_HOLDOUT=once)
fi
run=(docker compose exec -T -e DEMO_DATA=true -e "RUN_DATE=$date" ${holdout[@]+"${holdout[@]}"} ${provider[@]+"${provider[@]}"} app node eval/proposal.ts "$cases")
if [[ $cases == proposal-holdout.json ]]; then
  # The container's own freeze must be the tree's, or its code is not the code that was committed.
  inside=$(docker compose exec -T app cat eval/proposal-freeze.json) || refuse "the app container does not answer: is the stack up?"
  [[ -f app/eval/proposal-freeze.json && $inside == "$(cat app/eval/proposal-freeze.json)" ]] || refuse "the container's proposal-freeze.json is not the tree's: rebuild the image from this tree."
fi
"${run[@]}" --check >/dev/null || refuse "the runner refused (see above), or the app container is not up. Nothing was claimed."
mkdir -p "$results"
base="$results/$(basename "${cases/-cases/}" .json)${LLM_PROVIDER:+-$LLM_PROVIDER}-$date"
# A result is evidence: a second run on one day gets its own file.
out="$base.json"; n=2
while [[ -e $out || -e $out.tmp ]]; do out="$base-$n.json"; n=$((n + 1)); done
# The runner prints one ROW line per finished case: they are kept beside the claim, so a run that dies leaves its data.
split_rows() { while IFS= read -r line; do if [[ $line == 'ROW '* ]]; then printf '%s\n' "${line#ROW }" >>"$1"; else printf '%s\n' "$line" >&2; fi; done; }
status=0
exec 3> >(split_rows "$out.tmp.rows")
splitter=$!
"${run[@]}" <app/examples/school-words.txt >"$out.tmp" 2>&3 || status=$?
exec 3>&-
wait "$splitter" || true # the last ROW lines are written before the claim is judged
((status == 0)) || { echo "The run failed (status $status); $out.tmp and $out.tmp.rows are kept and count as the claim." >&2; exit "$status"; }
mv "$out.tmp" "$out"
rm -f "$out.tmp.rows"
echo "Result saved to $out" >&2
