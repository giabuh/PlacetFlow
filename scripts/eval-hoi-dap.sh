#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Runs the questions evaluation (real model, the demo users' own tokens, nothing written) in the running app container and
# keeps the JSON result in app/eval/results/. The holdout is measured once: HOIDAP_HOLDOUT=once, a clean tree, the image built
# from it, and no earlier holdout result in the folder or anywhere in the history. The demo password is read from .env and
# passed to the container, never printed.
# PLACETFLOW_STACK_DIR: the checkout whose stack is running and whose .env holds the password (default: this one; set it when
# running from a git worktree).
# Usage: scripts/eval-hoi-dap.sh [hoi-dap-cases.json | hoi-dap-holdout.json]
#        scripts/eval-hoi-dap.sh --freeze     (writes app/eval/hoi-dap-freeze.json from the running image)
#        LLM_PROVIDER=ollama scripts/eval-hoi-dap.sh   (the dev set on another provider; the result name carries it)
set -euo pipefail
cd "$(dirname "$0")/.."
results=${HOIDAP_RESULTS_DIR:-app/eval/results}
refuse() { echo "Refused: $1" >&2; exit 1; }
stack=${PLACETFLOW_STACK_DIR:-.}
compose() { docker compose --project-directory "$stack" "$@"; }
pw=$(grep '^DEMO_USER_PASSWORD=' "$stack/.env" | cut -d= -f2-) || refuse "DEMO_USER_PASSWORD is not in $stack/.env"
[[ -n $pw ]] || refuse "DEMO_USER_PASSWORD is empty in .env"
if [[ ${1:-} == --freeze ]]; then
  compose exec -T app node eval/hoi-dap.js hoi-dap-cases.json --freeze >app/eval/hoi-dap-freeze.json
  echo "Freeze written to app/eval/hoi-dap-freeze.json: commit it, then rebuild the image before the holdout." >&2
  exit 0
fi
cases=${1:-hoi-dap-cases.json}
[[ $cases == hoi-dap-cases.json || $cases == hoi-dap-holdout.json ]] || refuse "unknown cases file: $cases"
holdout=()
if [[ $cases == hoi-dap-holdout.json ]]; then
  [[ ${HOIDAP_HOLDOUT:-} == once ]] || refuse "the holdout runs once, on the frozen code. Set HOIDAP_HOLDOUT=once if that is what you mean."
  shopt -s nullglob
  earlier=("$results"/hoi-dap-holdout-*)
  shopt -u nullglob
  past=$(git log --all --name-only --format= -- ':(glob)**/hoi-dap-holdout-*') || refuse "git cannot list the history, so earlier results cannot be ruled out."
  [[ ${#earlier[@]} -eq 0 && -z $past ]] || refuse "a holdout result already exists: the set is no longer unseen."
  dirty=$(git status --porcelain -- app/server app/eval ':(exclude)app/eval/results') || refuse "git status failed."
  [[ -z $dirty ]] || refuse "commit the code, the cases and the freeze first, so the result can be tied to their text."
  inside=$(compose exec -T app cat eval/hoi-dap-freeze.json) || refuse "the app container does not answer: is the stack up?"
  [[ -f app/eval/hoi-dap-freeze.json && $inside == "$(cat app/eval/hoi-dap-freeze.json)" ]] || refuse "the container's hoi-dap-freeze.json is not the tree's: rebuild the image from this tree."
  holdout=(-e HOIDAP_HOLDOUT=once)
fi
provider=()
if [[ -n ${LLM_PROVIDER:-} ]]; then
  # The holdout runs once on the model the runner names; another provider is a dev measurement only.
  [[ $cases == hoi-dap-cases.json ]] || refuse "LLM_PROVIDER is for the dev set only: unset it for the holdout."
  provider=(-e "LLM_PROVIDER=$LLM_PROVIDER")
fi
run=(compose exec -T -e "DEMO_USER_PASSWORD=$pw" ${holdout[@]+"${holdout[@]}"} ${provider[@]+"${provider[@]}"} app node eval/hoi-dap.js "$cases")
"${run[@]}" --check >/dev/null || refuse "the runner refused (see above), or the app container is not up. Nothing was claimed."
mkdir -p "$results"
base="$results/$(basename "${cases/-cases/}" .json)${LLM_PROVIDER:+-$LLM_PROVIDER}-$(date +%F)"
out="$base.json"; n=2
while [[ -e $out || -e $out.tmp ]]; do out="$base-$n.json"; n=$((n + 1)); done
status=0
"${run[@]}" >"$out.tmp" || status=$?
((status == 0)) || { echo "The run failed (status $status); $out.tmp is kept and counts as the claim." >&2; exit "$status"; }
mv "$out.tmp" "$out"
echo "Result saved to $out" >&2
