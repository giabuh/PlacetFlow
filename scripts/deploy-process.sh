#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Uploads a process package (one .bpmn20.xml plus its .dmn files) through the app, which validates and pins it.
# Usage: scripts/deploy-process.sh app/processes/duyet-to-trinh.bpmn20.xml app/processes/duyet-to-trinh.*.dmn
# Signs in as a process administrator: ADMIN_USER (default qt.quytrinh), ADMIN_PASSWORD (default DEMO_USER_PASSWORD).
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -ge 1 ] || { echo "usage: $0 <file.bpmn20.xml> [file.dmn ...]" >&2; exit 1; }
for f in "$@"; do [ -f "$f" ] || { echo "No such file: $f" >&2; exit 1; }; done
set -a; . ./.env; set +a

BASE=${PLACETFLOW_URL:-http://localhost:9080}
token=$(curl -sf "$BASE/auth/realms/placetflow/protocol/openid-connect/token" -d grant_type=password -d client_id=placetflow-web \
  -d "username=${ADMIN_USER:-qt.quytrinh}" --data-urlencode "password=${ADMIN_PASSWORD:-$DEMO_USER_PASSWORD}" | jq -r .access_token) \
  || { echo "Could not sign in as ${ADMIN_USER:-qt.quytrinh}" >&2; exit 1; }
# Piped, not passed as an argument: one argument is capped at 128 KB and a BPMN may be 256 KB.
for f in "$@"; do jq -n --arg name "$(basename "$f")" --rawfile content "$f" '{name: $name, content: $content}'; done | jq -s '{files: .}' |
  curl -s --fail-with-body -H "Authorization: Bearer $token" -H 'Content-Type: application/json' --data-binary @- \
    "$BASE/api/admin/processes" | jq .
