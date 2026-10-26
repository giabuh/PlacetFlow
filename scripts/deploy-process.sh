#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Deploys a BPMN file to the platform. The app shows the new process without any code change.
# Usage: scripts/deploy-process.sh app/processes/extra/dang-ky-cong-tac.bpmn20.xml
set -euo pipefail
cd "$(dirname "$0")/.."
file=${1:?usage: $0 <file.bpmn20.xml>}
[ -f "$file" ] || { echo "No such file: $file" >&2; exit 1; }
set -a; . ./.env; set +a

token=$(curl -sf http://localhost:8080/realms/dxos/protocol/openid-connect/token \
  -d grant_type=client_credentials -d client_id=dxos-bff \
  --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token)
curl -sf -H "Authorization: Bearer $token" -F "file=@$file" \
  http://localhost:9080/workflow/repository/deployments | jq '{id, name, deploymentTime}'
