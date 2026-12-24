#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Checks that the 4 Tier 1 core services answer, and that the gateway blocks calls it must block.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

GW=${PLACETFLOW_URL:-${PUBLIC_URL:-http://localhost:${GATEWAY_PORT:-9080}}}
# A wrong address used to end the script with no word (curl -f under set -e), or reach another stack on 9080.
[ "$(curl -s -o /dev/null --connect-timeout 5 -w '%{http_code}' "$GW/auth/realms/placetflow")" = 200 ] || {
  echo "Không gọi được PlacetFlow ở $GW: đặt PLACETFLOW_URL (hoặc PUBLIC_URL) trong .env thành địa chỉ cổng, ví dụ http://localhost:9080." >&2; exit 1; }
TOKEN_URL=$GW/auth/realms/placetflow/protocol/openid-connect/token
fail=0
check() { # name expected actual
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (expected $2, got $3)"; fail=1; fi
}
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

# A clean install has one account; the sample data has a requester and a reviewer of its own (the enterprise is the default).
LOGIN_PASSWORD=$DEMO_USER_PASSWORD
if [ "${DEMO_DATA:-true}" = false ]; then DEMO_LOGIN=quan.tri; LOGIN_PASSWORD=${QUAN_TRI_PASSWORD:-$DEMO_USER_PASSWORD}
elif [ "${DEMO_ORG:-doanh-nghiep}" = truong ]; then DEMO_LOGIN=2280600001; REVIEWER=canbo.ctsv
else DEMO_LOGIN=nv.mkt; REVIEWER=tp.mkt; fi
user=$(curl -sf "$TOKEN_URL" -d grant_type=password -d client_id=placetflow-web -d username=$DEMO_LOGIN \
  --data-urlencode "password=$LOGIN_PASSWORD" | jq -r .access_token) || true
svc=$(curl -sf "$TOKEN_URL" -d grant_type=client_credentials -d client_id=placetflow-bff \
  --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token) || true
token_of() { curl -sf "$TOKEN_URL" -d grant_type=password -d client_id=placetflow-web -d "username=$1" \
  --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token; }
check "identity: user gets a token" true "$([ -n "$user" ] && [ "$user" != null ] && echo true)"
check "identity: platform service gets a token" true "$([ -n "$svc" ] && [ "$svc" != null ] && echo true)"

# Flowable needs about a minute after `docker compose up`; without a service token there is nothing to wait for.
if [ -n "$svc" ] && [ "$svc" != null ]; then
  for _ in $(seq 60); do
    [ "$(code -H "Authorization: Bearer $svc" "$GW/workflow/repository/deployments")" = 200 ] && break
    sleep 3
  done
fi

check "gateway: /data without token is rejected" 401 "$(code "$GW/data/")"
check "gateway: /workflow without token is rejected" 401 "$(code "$GW/workflow/repository/deployments")"
check "gateway: forged token is rejected" 401 "$(code -H "Authorization: Bearer x${user:1}" "$GW/data/")"
check "gateway: user token cannot call /workflow" 403 "$(code -H "Authorization: Bearer $user" "$GW/workflow/repository/deployments")"
b64url() { base64 -w0 | tr '+/' '-_' | tr -d '='; }
claims=$(cut -d. -f2 <<<"$user" | tr '_-' '/+'); claims="$claims$(printf '%*s' $(( (4 - ${#claims} % 4) % 4 )) '' | tr ' ' '=')"
forge() { echo "$(cut -d. -f1 <<<"$user").$(base64 -d <<<"$claims" | jq -c "$1" | b64url).$(cut -d. -f3 <<<"$user")"; }
# The claim gate refuses a person's token first (403); a token forged to look like the service account passes the gate,
# and only the signature check stops it (401).
check "gateway: user token with forged azp cannot call /workflow" 403 "$(code -H "Authorization: Bearer $(forge '.azp="placetflow-bff"')" "$GW/workflow/repository/deployments")"
check "gateway: token forged as the service account fails its signature" 401 "$(code -H "Authorization: Bearer $(forge '.azp="placetflow-bff" | .preferred_username="service-account-placetflow-bff"')" "$GW/workflow/repository/deployments")"
check "gateway: an MCP token cannot call /data" 403 "$(code -H "Authorization: Bearer $(forge '.azp="placetflow-mcp"')" "$GW/data/")"
check "gateway: an MCP token with a lowercase bearer scheme cannot call /data" 403 "$(code -H "Authorization: bearer $(forge '.azp="placetflow-mcp"')" "$GW/data/")"
check "gateway: an MCP token in X-Access-Token cannot call /data" 403 "$(code -H "X-Access-Token: $(forge '.azp="placetflow-mcp"')" "$GW/data/")"
check "gateway: a user token in X-Access-Token cannot call /workflow" 403 "$(code -H "X-Access-Token: $user" "$GW/workflow/repository/deployments")"
check "data: auto API (OpenAPI) via gateway" 200 "$(code -H "Authorization: Bearer $user" "$GW/data/")"
check "data: platform service token is accepted by PostgREST (role app_service)" 200 \
  "$(code -H "Authorization: Bearer $svc" "$GW/data/")"
[ "${DEMO_DATA:-true}" = false ] || check "identity: a reviewer ($REVIEWER) gets a token" true "$(t=$(token_of "$REVIEWER"); [ -n "$t" ] && [ "$t" != null ] && echo true)"
check "workflow: Flowable via gateway (service token)" 200 "$(code -H "Authorization: Bearer $svc" "$GW/workflow/repository/deployments")"

# Host port of SeaweedFS S3 (8333 in docker-compose.yml); a stack that remaps it sets STORAGE_PORT in .env.
S3=http://localhost:${STORAGE_PORT:-8333}
bucket="smoke-$RANDOM"
code -X PUT "$S3/$bucket" >/dev/null
echo hello | curl -s -o /dev/null -X PUT --data-binary @- "$S3/$bucket/hello.txt"
check "storage: S3 put/get" hello "$(curl -s "$S3/$bucket/hello.txt")"
PUB=${PUBLIC_URL:-http://localhost:9080}
check "identity: OIDC discovery returns 200" 200 "$(code "$GW/auth/realms/placetflow/.well-known/openid-configuration")"
check "identity: OIDC discovery issuer is fixed to public /auth" \
  "$PUB/auth/realms/placetflow" \
  "$(curl -sf "$GW/auth/realms/placetflow/.well-known/openid-configuration" | jq -r .issuer)"
check "identity: OIDC certs returns 200" 200 "$(code "$GW/auth/realms/placetflow/protocol/openid-connect/certs")"
login_url="$GW/auth/realms/placetflow/protocol/openid-connect/auth?client_id=placetflow-web&response_type=code&scope=openid&redirect_uri=$PUB/&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256"
check "identity: login page returns 200" 200 "$(code "$login_url")"
theme_asset=$(curl -sf "$login_url" | grep -oE '/auth/resources/[^"'\'' >]+' | head -n 1 || true)
check "identity: login theme asset is found and returns 200" 200 "$([ -n "$theme_asset" ] && code "$GW$theme_asset" || echo none)"

# public gateway never exposes the Keycloak admin surface
for p in \
  /auth \
  /auth/ \
  /auth/admin/ \
  '/auth/admin;x/' \
  /auth/admin%3Bx/ \
  /auth/admin/master/console/ \
  /auth//admin/ \
  /auth/%61dmin/ \
  /auth/./admin/ \
  /auth/resources/../admin/ \
  /auth/realms/master/ \
  '/auth/realms/master;x/' \
  '/auth/realms;x/master/' \
  /auth/realms/%6daster/ \
  /auth/realms/placetflow/../master/ \
  '/auth/realms/placetflow/..;/master/' \
  '/auth/realms/placetflow;x/' \
  '/auth;x/realms/master/' \
  '/auth/admin;x/serverinfo' \
  /auth/realms/sach/
do
  check "gateway blocks $p" 403 "$(code --path-as-is "$GW$p")"
done
check "gateway blocks POST /auth/realms/master;x/protocol/openid-connect/token" 403 \
  "$(code --path-as-is -d 'grant_type=password&client_id=admin-cli&username=admin&password=sai' "$GW/auth/realms/master;x/protocol/openid-connect/token")"

# Asked of compose, not of localhost:8080 and :8000: another program on this machine may hold those ports.
check "ports: Keycloak is published on this machine only" "" "$(docker compose port keycloak 8080 2>/dev/null | grep -v '^127\.0\.0\.1:' || true)"
check "ports: app 8000 is not exposed" "" "$(docker compose port app 8000 2>/dev/null | grep -E ':[1-9][0-9]*$' || true)"
if docker compose ps --status running app 2>/dev/null | grep -q app; then
  check "gateway: / serves the web app" 200 "$(code "$GW/")"
fi
if docker compose ps --status running mattermost 2>/dev/null | grep -q mattermost; then
  check "chat: Mattermost answers behind /chat" 200 "$(code "$GW/chat/api/v4/system/ping")"
  check "chat: password sign-in is off" true "$(curl -s "$GW/chat/api/v4/config/client?format=old" | jq -r '.EnableSignInWithEmail == "false" and .EnableSignInWithUsername == "false"')"
fi

if [ "${MCP_ENABLED:-}" = 1 ]; then
  check "mcp: /mcp without a token is rejected" 401 "$(code -X POST -H 'Content-Type: application/json' -d '{}' "$GW/mcp")"
  check "mcp: the resource metadata is public" 200 "$(code "$GW/.well-known/oauth-protected-resource/mcp")"
  check "mcp: a web-app token is rejected" 401 "$(code -X POST -H "Authorization: Bearer $user" -H 'Content-Type: application/json' -d '{}' "$GW/mcp")"
fi

exit $fail
