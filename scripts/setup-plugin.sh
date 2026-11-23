#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Plugin framework: lets the user-administration service account (placetflow-users) create and read the plugin-* Keycloak
# clients. The realm file is imported only once, so this also reaches installations made before plugins existed.
# scripts/up.sh runs it; it is safe to run again and never prints a secret.
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/init-env.sh >/dev/null
set -a; . ./.env; set +a
kc=http://127.0.0.1:8081/auth
R=$kc/admin/realms/placetflow
token=$(curl -sf -d grant_type=password -d client_id=admin-cli -d username=admin \
  --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" "$kc/realms/master/protocol/openid-connect/token" | jq -r .access_token) \
  || { echo "Không đăng nhập được Keycloak quản trị: kiểm tra Keycloak đã chạy chưa." >&2; exit 1; }
A=(-H "Authorization: Bearer $token" -H 'Content-Type: application/json')
cid() { curl -sf "${A[@]}" "$R/clients?clientId=$1" | jq -r '.[0].id // empty'; }
rm_id=$(cid realm-management); users_id=$(cid placetflow-users)
[ -n "$rm_id" ] && [ -n "$users_id" ] || { echo "Realm placetflow chưa có client placetflow-users: bỏ qua cấp quyền plugin." >&2; exit 0; }
sa=$(curl -sf "${A[@]}" "$R/clients/$users_id/service-account-user" | jq -r .id)
roles=$(for r in view-clients manage-clients; do curl -sf "${A[@]}" "$R/clients/$rm_id/roles/$r"; done | jq -s .)
# Adding a role the account already has changes nothing.
curl -sf -X POST "${A[@]}" -d "$roles" "$R/users/$sa/role-mappings/clients/$rm_id" >/dev/null
echo "Đã cấp quyền quản lý client plugin cho placetflow-users."
