#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Prepares the MCP door (MCP_ENABLED=1). scripts/up.sh runs it; it is safe to run again and never prints a secret.
#  1. Keycloak client placetflow-mcp: public, PKCE S256, consent screen, token narrowed (no roles), audience <PUBLIC_URL>/mcp.
#     Added here rather than in the realm file, so it also reaches installations made before the MCP door existed.
#     Its browser flow is overridden to mcp-browser (no SSO shortcut), see below.
#  2. Brute-force detection on for the realm (the door is reachable from the internet).
#  3. The token exchange for placetflow-bff (scripts/kc-token-exchange.sh), so the door works with the chat profile off.
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/init-env.sh >/dev/null
set -a; . ./.env; set +a
export MSYS_NO_PATHCONV=1

[ "${MCP_ENABLED:-}" = 1 ] || { echo "Cửa MCP đang tắt: thêm MCP_ENABLED=1 vào .env rồi chạy scripts/up.sh" >&2; exit 1; }
public=${PUBLIC_URL:-http://localhost:9080}; public=${public%/}  # a trailing slash would give //mcp

kc=${KC_ADMIN_URL:-http://127.0.0.1:8081/auth}
kc_token=$(curl -sf -d grant_type=password -d client_id=admin-cli -d username=admin \
  --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" "$kc/realms/master/protocol/openid-connect/token" | jq -r .access_token)
A=(-H "Authorization: Bearer $kc_token" -H 'Content-Type: application/json')
R=$kc/admin/realms/placetflow

# Browser flow for this client only: a copy of the realm's browser flow without the Cookie authenticator, the identity-provider
# redirector and the organization step, so the AI app always asks for username and password (and OTP when set) and the
# account is never taken silently from a web SSO session. The copy is made once and is not re-synced if the realm's browser flow
# is tightened later (delete mcp-browser and run this again to refresh); pruning an already pruned flow does nothing.
flow=mcp-browser
fid() { curl -sf "${A[@]}" "$R/authentication/flows" | jq -r --arg a "$flow" '.[] | select(.alias == $a) | .id'; }
execs() { curl -sf "${A[@]}" "$R/authentication/flows/$flow/executions"; }
prune='.[] | select(.level == 0 and (.providerId == "auth-cookie" or .providerId == "identity-provider-redirector" or ((.displayName // "") | test("Organization$")))) | .id'
fail() { echo "Không chuẩn bị được luồng đăng nhập $flow của cửa MCP; kiểm tra Keycloak rồi chạy lại." >&2; exit 1; }
if [ -z "$(fid)" ]; then
  realm_flow=$(curl -sf "${A[@]}" "$R" | jq -r .browserFlow) && [ -n "$realm_flow" ] || fail
  curl -sf -X POST "${A[@]}" -d "{\"newName\":\"$flow\"}" "$R/authentication/flows/$realm_flow/copy" >/dev/null || fail
fi
list=$(execs | jq -r "$prune") || fail
for e in $list; do
  curl -sf -X DELETE "${A[@]}" "$R/authentication/executions/$e" >/dev/null || fail
done
# The passkey step-up flow (setup-passkey.sh), when bound, adds a conditional "loa1" branch (password) that is SKIPPED while the web
# SSO session already holds level 1 (loa-max-age 36000), and a "loa2" passkey branch. Drop loa2 and make loa1 always ask (max-age 0).
for e in $(execs | jq -r '.[] | select(.level == 1 and ((.displayName // "") | test("loa2$"))) | .id'); do
  curl -sf -X DELETE "${A[@]}" "$R/authentication/executions/$e" >/dev/null || fail
done
confs=$(execs | jq -r '.[] | select(.providerId == "conditional-level-of-authentication") | .authenticationConfig // empty') || fail
for c in $confs; do
  cfg=$(curl -sf "${A[@]}" "$R/authentication/config/$c") || fail
  [ "$(jq -r '.config["loa-condition-level"]' <<<"$cfg")" = 1 ] || continue
  jq '.config["loa-max-age"] = "0"' <<<"$cfg" | curl -sf -X PUT "${A[@]}" --data-binary @- "$R/authentication/config/$c" >/dev/null || fail
done
for c in $confs; do
  cfg=$(curl -sf "${A[@]}" "$R/authentication/config/$c") || fail
  [ "$(jq -r '.config["loa-condition-level"]' <<<"$cfg")" != 1 ] || [ "$(jq -r '.config["loa-max-age"]' <<<"$cfg")" = 0 ] || fail
done
left=$(execs | jq -r '.[] | select(.level == 0 and (.providerId == "auth-cookie" or .providerId == "identity-provider-redirector")) | .id') || fail
[ -z "$left" ] || fail
left=$(execs | jq -r '.[] | select(.providerId == "webauthn-authenticator-passwordless") | .id') || fail
[ -z "$left" ] || fail
flow_id=$(fid)

client=$(jq -n --arg url "$public" --arg flow "$flow_id" '{
  clientId: "placetflow-mcp", name: "Trợ lý AI (Claude, ChatGPT)", enabled: true, publicClient: true,
  standardFlowEnabled: true, directAccessGrantsEnabled: false, implicitFlowEnabled: false, serviceAccountsEnabled: false,
  consentRequired: true, fullScopeAllowed: false, attributes: {"pkce.code.challenge.method": "S256"},
  authenticationFlowBindingOverrides: {browser: $flow},
  redirectUris: ["https://claude.ai/api/mcp/auth_callback", "https://chatgpt.com/connector_platform_oauth_redirect",
    "https://chatgpt.com/connector/oauth/*", "http://localhost/*", "http://127.0.0.1/*"] }')
mapper=$(jq -n --arg aud "$public/mcp" '{ name: "mcp-audience", protocol: "openid-connect", protocolMapper: "oidc-audience-mapper",
  config: { "included.custom.audience": $aud, "access.token.claim": "true", "id.token.claim": "false" } }')
id=$(curl -sf "${A[@]}" "$R/clients?clientId=placetflow-mcp" | jq -r '.[0].id // empty')
if [ -z "$id" ]; then
  printf '%s' "$client" | curl -sf -X POST "${A[@]}" --data-binary @- "$R/clients" >/dev/null
  id=$(curl -sf "${A[@]}" "$R/clients?clientId=placetflow-mcp" | jq -r '.[0].id')
else
  printf '%s' "$client" | curl -sf -X PUT "${A[@]}" --data-binary @- "$R/clients/$id" >/dev/null
fi

# The audience mapper: created once, updated in place when PUBLIC_URL changes.
mid=$(curl -sf "${A[@]}" "$R/clients/$id/protocol-mappers/models" | jq -r '.[] | select(.name == "mcp-audience") | .id')
if [ -z "$mid" ]; then
  printf '%s' "$mapper" | curl -sf -X POST "${A[@]}" --data-binary @- "$R/clients/$id/protocol-mappers/models" >/dev/null
else
  printf '%s' "$mapper" | jq --arg i "$mid" '. + {id: $i}' | curl -sf -X PUT "${A[@]}" --data-binary @- "$R/clients/$id/protocol-mappers/models/$mid" >/dev/null
fi

# Scopes: no `roles` (the token carries no realm or account roles and no `account` audience); `offline_access` optional.
scope_id() { curl -sf "${A[@]}" "$R/client-scopes" | jq -r --arg n "$1" '.[] | select(.name == $n) | .id'; }
off_id=$(scope_id offline_access)
# microprofile-jwt too: its `groups` mapper can put realm role names in the token when a client asks for that scope.
for n in roles microprofile-jwt; do
  sid=$(scope_id "$n")
  [ -z "$sid" ] || { curl -sf -X DELETE "${A[@]}" "$R/clients/$id/default-client-scopes/$sid" >/dev/null; curl -sf -X DELETE "${A[@]}" "$R/clients/$id/optional-client-scopes/$sid" >/dev/null; }
done
[ -z "$off_id" ] || curl -sf -X PUT "${A[@]}" "$R/clients/$id/optional-client-scopes/$off_id" >/dev/null

# Brute-force detection: a minimal update, Keycloak leaves the realm fields that are absent as they are.
curl -sf -X PUT "${A[@]}" -d '{"bruteForceProtected":true}' "$R" >/dev/null

. ./scripts/kc-token-exchange.sh

echo "Cửa MCP sẵn sàng: $public/mcp (client Keycloak placetflow-mcp)"
