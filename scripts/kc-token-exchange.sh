# SPDX-License-Identifier: Apache-2.0
# Sourced by setup-chat.sh and setup-mcp.sh (needs $kc and $kc_token set): lets the client placetflow-bff get an access token for a
# person (token exchange, audience placetflow-web), so the chat assistant and the MCP door read data as the person who asked.
# Only placetflow-bff gets the grant. Safe to run again.
# 1b. Token exchange for the chat assistant (preview feature, enabled in docker-compose.yml). Safe to run again.
A=(-H "Authorization: Bearer $kc_token" -H 'Content-Type: application/json')
R=$kc/admin/realms/placetflow
cid() { curl -sf "${A[@]}" "$R/clients?clientId=$1" | jq -r '.[0].id'; }
rm_id=$(cid realm-management); bff_id=$(cid placetflow-bff); web_id=$(cid placetflow-web)
# Turning the permissions on first creates the authorization server of realm-management: on a fresh realm it does not exist
# before, and asking it for the policy would be a 404.
imp=$(curl -sf -X PUT "${A[@]}" -d '{"enabled":true}' "$R/users-management-permissions" | jq -r '.scopePermissions.impersonate')
tx=$(curl -sf -X PUT "${A[@]}" -d '{"enabled":true}' "$R/clients/$web_id/management/permissions" | jq -r '.scopePermissions["token-exchange"]')
AZ=$R/clients/$rm_id/authz/resource-server
pol=$(curl -sf "${A[@]}" "$AZ/policy?name=tro-ly-bff" | jq -r '.[0].id // empty')
if [ -z "$pol" ]; then
  pol=$(curl -sf -X POST "${A[@]}" -d "{\"name\":\"tro-ly-bff\",\"clients\":[\"$bff_id\"],\"logic\":\"POSITIVE\"}" "$AZ/policy/client" | jq -r .id)
fi
grant() { # the scope permission id: only the policy tro-ly-bff decides it
  local body; body=$(curl -sf "${A[@]}" "$AZ/permission/scope/$1" | jq --arg p "$pol" '. + {policies: [$p], decisionStrategy: "UNANIMOUS"}')
  printf '%s' "$body" | curl -sf -X PUT "${A[@]}" --data-binary @- "$AZ/permission/scope/$1" >/dev/null
}
grant "$imp"
grant "$tx"
