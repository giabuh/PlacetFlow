#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Checks that the 4 Tier 1 core services answer, and that the gateway blocks calls it must block.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

GW=${DXOS_URL:-http://localhost:9080}
TOKEN_URL=$GW/auth/realms/dxos/protocol/openid-connect/token
fail=0
check() { # name expected actual
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (expected $2, got $3)"; fail=1; fi
}
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

user=$(curl -sf "$TOKEN_URL" -d grant_type=password -d client_id=dxos-web -d username=2280600001 \
  --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
svc=$(curl -sf "$TOKEN_URL" -d grant_type=client_credentials -d client_id=dxos-bff \
  --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token)
token_of() { curl -sf "$TOKEN_URL" -d grant_type=password -d client_id=dxos-web -d "username=$1" \
  --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token; }
check "identity: user gets a token" true "$([ -n "$user" ] && [ "$user" != null ] && echo true)"
check "identity: platform service gets a token" true "$([ -n "$svc" ] && [ "$svc" != null ] && echo true)"

# Flowable needs about a minute after `docker compose up`.
for _ in $(seq 60); do
  [ "$(code -H "Authorization: Bearer $svc" "$GW/workflow/repository/deployments")" = 200 ] && break
  sleep 3
done

check "gateway: /data without token is rejected" 401 "$(code "$GW/data/")"
check "gateway: /workflow without token is rejected" 401 "$(code "$GW/workflow/repository/deployments")"
check "gateway: forged token is rejected" 401 "$(code -H "Authorization: Bearer x${user:1}" "$GW/data/")"
check "gateway: user token cannot call /workflow" 403 "$(code -H "Authorization: Bearer $user" "$GW/workflow/repository/deployments")"
b64url() { base64 -w0 | tr '+/' '-_' | tr -d '='; }
claims=$(cut -d. -f2 <<<"$user" | tr '_-' '/+'); claims="$claims$(printf '%*s' $(( (4 - ${#claims} % 4) % 4 )) '' | tr ' ' '=')"
fake_azp=$(cut -d. -f1 <<<"$user").$(base64 -d <<<"$claims" | jq -c '.azp="dxos-bff"' | b64url).$(cut -d. -f3 <<<"$user")
check "gateway: user token with forged azp cannot call /workflow" 401 "$(code -H "Authorization: Bearer $fake_azp" "$GW/workflow/repository/deployments")"
check "data: auto API (OpenAPI) via gateway" 200 "$(code -H "Authorization: Bearer $user" "$GW/data/")"
check "data: platform service token is accepted by PostgREST (role app_service)" 200 \
  "$(code -H "Authorization: Bearer $svc" "$GW/data/")"
check "identity: CTSV officer gets a token" true "$(t=$(token_of canbo.ctsv); [ -n "$t" ] && [ "$t" != null ] && echo true)"
check "workflow: Flowable via gateway (service token)" 200 "$(code -H "Authorization: Bearer $svc" "$GW/workflow/repository/deployments")"

bucket="smoke-$RANDOM"
code -X PUT "http://localhost:8333/$bucket" >/dev/null
echo hello | curl -s -o /dev/null -X PUT --data-binary @- "http://localhost:8333/$bucket/hello.txt"
check "storage: S3 put/get" hello "$(curl -s "http://localhost:8333/$bucket/hello.txt")"
check "identity: OIDC discovery issuer is fixed to public /auth" \
  "${PUBLIC_URL:-http://localhost:9080}/auth/realms/dxos" \
  "$(curl -sf "$GW/auth/realms/dxos/.well-known/openid-configuration" | jq -r .issuer)"
check "gateway: /auth/admin is blocked on 9080" 403 "$(code "$GW/auth/admin/")"
check "gateway: /auth/realms/master is blocked on 9080" 403 "$(code "$GW/auth/realms/master/")"
check "ports: Keycloak 8080 is not exposed" 000 "$(code --connect-timeout 2 http://localhost:8080/ || true)"
check "ports: app 8000 is not exposed" 000 "$(code --connect-timeout 2 http://localhost:8000/ || true)"
if docker compose ps --status running app 2>/dev/null | grep -q app; then
  check "gateway: / serves the web app" 200 "$(code "$GW/")"
fi

exit $fail
