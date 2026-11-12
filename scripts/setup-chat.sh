#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Prepares the team chat (profile chat). scripts/up.sh runs it; it is safe to run again and never prints a secret.
#  1. Keycloak client dxos-chat, through which Mattermost signs people in. Added here rather than in the realm file:
#     the realm is imported only once, so this also reaches installations made before the chat existed.
#  2. A Mattermost system administrator nobody signs in as (sign-in by password is off), created first so that the
#     first person to sign in does not become administrator.
#  1b. Keycloak lets the client dxos-bff get an access token for a person (token exchange, audience dxos-web), so the chat
#     assistant reads data as the person who asked. Only dxos-bff gets the grant.
#  3. The bot "placetflow" (system administrator: it creates the channels and adds people to them) and its token in .env.
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/init-env.sh >/dev/null
set -a; . ./.env; set +a
export COMPOSE_PATH_SEPARATOR=:
# Git Bash on Windows would rewrite the /-paths in the arguments below.
export MSYS_NO_PATHCONV=1

case ",${COMPOSE_PROFILES:-}," in
  *,chat,*) ;;
  *) echo "Chat đang tắt: thêm COMPOSE_PROFILES=chat vào .env rồi chạy scripts/up.sh" >&2; exit 1 ;;
esac
public=${PUBLIC_URL:-http://localhost:9080}
docker compose up -d --wait mattermost >/dev/null 2>&1

# 1. Keycloak client (admin console port, this machine only)
kc=http://127.0.0.1:8081/auth
kc_token=$(curl -sf -d grant_type=password -d client_id=admin-cli -d username=admin \
  --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" "$kc/realms/master/protocol/openid-connect/token" | jq -r .access_token)
client=$(jq -n --arg secret "$CHAT_CLIENT_SECRET" --arg url "$public" '{
  clientId: "dxos-chat", name: "Chat (Mattermost)", enabled: true, publicClient: false, secret: $secret,
  standardFlowEnabled: true, directAccessGrantsEnabled: false, serviceAccountsEnabled: false,
  redirectUris: [($url + "/chat/*")], webOrigins: [$url] }')
id=$(curl -sf -H "Authorization: Bearer $kc_token" "$kc/admin/realms/dxos/clients?clientId=dxos-chat" | jq -r '.[0].id // empty')
if [ -z "$id" ]; then
  printf '%s' "$client" | curl -sf -X POST -H "Authorization: Bearer $kc_token" -H 'Content-Type: application/json' \
    --data-binary @- "$kc/admin/realms/dxos/clients" >/dev/null
else
  printf '%s' "$client" | curl -sf -X PUT -H "Authorization: Bearer $kc_token" -H 'Content-Type: application/json' \
    --data-binary @- "$kc/admin/realms/dxos/clients/$id" >/dev/null
fi

# 1b. Token exchange for the chat assistant (preview feature, enabled in docker-compose.yml). Safe to run again.
A=(-H "Authorization: Bearer $kc_token" -H 'Content-Type: application/json')
R=$kc/admin/realms/dxos
cid() { curl -sf "${A[@]}" "$R/clients?clientId=$1" | jq -r '.[0].id'; }
rm_id=$(cid realm-management); bff_id=$(cid dxos-bff); web_id=$(cid dxos-web)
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

# 2 and 3. Mattermost, through its local socket inside the container (no password or token needed)
mm() { docker compose exec -T mattermost mmctl --local "$@"; }
rand() { head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24; }
if ! mm user search chat-admin >/dev/null 2>&1; then
  mm user create --username chat-admin --email chat-admin@users.invalid --password "$(rand)" \
    --system-admin --disable-welcome-email >/dev/null
fi
field() { grep -o "\"$1\": *\"[A-Za-z0-9]*\"" | head -n1 | cut -d'"' -f4; }
# The bot was called dxos before the product was renamed: renaming the account keeps its id, its token and its channels.
if ! mm user search placetflow >/dev/null 2>&1 && mm user search dxos >/dev/null 2>&1; then
  mm bot update dxos --username placetflow --display-name PlacetFlow --description "Báo việc mới và kết quả hồ sơ từ PlacetFlow" >/dev/null \
    || echo "Không đổi được tên bot dxos, sẽ tạo bot placetflow mới" >&2
fi
if ! mm user search placetflow >/dev/null 2>&1; then
  # Creating a bot is not allowed in local mode: a short-lived token of chat-admin does it, then is revoked.
  out=$(mm token generate chat-admin setup-chat --json)
  admin_token=$(field token <<<"$out")
  printf '%s' '{"username":"placetflow","display_name":"PlacetFlow","description":"Báo việc mới và kết quả hồ sơ từ PlacetFlow"}' |
    curl -sf -X POST -H "Authorization: Bearer $admin_token" -H 'Content-Type: application/json' \
      --data-binary @- "$public/chat/api/v4/bots" >/dev/null || created=no
  mm token revoke "$(field id <<<"$out")" >/dev/null
  [ "${created:-}" != no ] || { echo "Không tạo được bot placetflow" >&2; exit 1; }
fi
mm roles system-admin placetflow >/dev/null

me=""
if [ -n "${MATTERMOST_BOT_TOKEN:-}" ]; then
  me=$(curl -s -H "Authorization: Bearer $MATTERMOST_BOT_TOKEN" "$public/chat/api/v4/users/me" | jq -r '.username // empty')
fi
if [ "$me" != placetflow ]; then
  token=$(mm token generate placetflow dxos-bff --json | field token)
  [ -n "$token" ] || { echo "Không tạo được token cho bot placetflow" >&2; exit 1; }
  if grep -q '^MATTERMOST_BOT_TOKEN=' .env; then
    sed -i "s|^MATTERMOST_BOT_TOKEN=.*|MATTERMOST_BOT_TOKEN=$token|" .env
  else
    printf 'MATTERMOST_BOT_TOKEN=%s\n' "$token" >> .env
  fi
  # The app reads the token from its environment.
  MATTERMOST_BOT_TOKEN=$token docker compose up -d --wait app >/dev/null 2>&1
fi

echo "Chat sẵn sàng: $public/chat (đăng nhập bằng tài khoản PlacetFlow)"
