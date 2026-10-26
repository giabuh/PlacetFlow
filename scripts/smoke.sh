#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Checks that the 4 Tier 1 core services answer, and that the gateway blocks calls without a token.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

GW=http://localhost:9080
KC=http://localhost:8080
fail=0
check() { # name expected actual
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (expected $2, got $3)"; fail=1; fi
}
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

token=$(curl -sf "$KC/realms/dxos/protocol/openid-connect/token" \
  -d grant_type=password -d client_id=dxos-web -d username=demo \
  --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
check "identity: demo user gets a token" true "$([ -n "$token" ] && [ "$token" != null ] && echo true)"

# Flowable needs about a minute after `docker compose up`.
for _ in $(seq 60); do
  [ "$(code -H "Authorization: Bearer $token" "$GW/workflow/repository/deployments")" = 200 ] && break
  sleep 3
done

check "gateway: /data without token is rejected" 401 "$(code "$GW/data/")"
check "gateway: /workflow without token is rejected" 401 "$(code "$GW/workflow/repository/deployments")"
check "data: auto API (OpenAPI) via gateway" 200 "$(code -H "Authorization: Bearer $token" "$GW/data/")"
check "workflow: Flowable via gateway" 200 "$(code -H "Authorization: Bearer $token" "$GW/workflow/repository/deployments")"
check "gateway: forged token is rejected" 401 "$(code -H "Authorization: Bearer x${token:1}" "$GW/data/")"

bucket="smoke-$RANDOM"
code -X PUT "http://localhost:8333/$bucket" >/dev/null
echo hello | curl -s -o /dev/null -X PUT --data-binary @- "http://localhost:8333/$bucket/hello.txt"
check "storage: S3 put/get" hello "$(curl -s "http://localhost:8333/$bucket/hello.txt")"

exit $fail
