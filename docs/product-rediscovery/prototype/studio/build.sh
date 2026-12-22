#!/usr/bin/env bash
set -euo pipefail
src=$(cd "$(dirname "$0")" && pwd)
root=$(git -C "$src" rev-parse --show-toplevel)
out=$(mktemp -d)
git -C "$root" archive 12fcfe109b83f3e3b19d9b53979026189c041841 app LICENSE NOTICE | tar -x -C "$out"
cd "$out/app"
npm ci --no-audit --no-fund --ignore-scripts
mkdir studio
cp "$src"/*.{json,tsx,ts,css,html,mts} studio/
cd studio
npm ci --no-audit --no-fund --ignore-scripts
../node_modules/.bin/vue-tsc --noEmit -p .
../node_modules/.bin/vite build
node pack.mts
echo "$PWD/dist/studio.html"
