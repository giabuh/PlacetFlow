#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Plugin framework: lets the user-administration service account (placetflow-users) create and read the plugin-* Keycloak
# clients. The realm file is imported only once, so this also reaches installations made before plugins existed.
# scripts/up.sh runs it; it is safe to run again and never prints a secret. Every failure names the step and exits 1.
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/init-env.sh >/dev/null
set -a; . ./.env; set +a
kc=${KEYCLOAK_ADMIN_URL:-http://127.0.0.1:${KEYCLOAK_ADMIN_PORT:-8081}/auth}
echo "Keycloak quản trị: $kc (dự án compose ${COMPOSE_PROJECT_NAME:-placetflow})"
R=$kc/admin/realms/placetflow
die() { echo "Chưa cấp được quyền quản lý client plugin: $1" >&2; exit 1; }
token=$(curl -sf -d grant_type=password -d client_id=admin-cli -d username=admin \
  --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" "$kc/realms/master/protocol/openid-connect/token" | jq -er .access_token) \
  || die "không đăng nhập được Keycloak quản trị (Keycloak đã chạy chưa?)."
A=(-H "Authorization: Bearer $token" -H 'Content-Type: application/json')
get() { curl -sf "${A[@]}" "$R$1"; }
cid() { get "/clients?clientId=$1" | jq -er '.[0].id // ""'; }
rm_id=$(cid realm-management) || die "không đọc được client realm-management của realm placetflow."
users_id=$(cid placetflow-users) || die "không đọc được client placetflow-users của realm placetflow."
[ -n "$rm_id" ] && [ -n "$users_id" ] || { echo "Realm placetflow chưa có client placetflow-users: bỏ qua cấp quyền plugin." >&2; exit 0; }
sa=$(get "/clients/$users_id/service-account-user" | jq -er .id) || die "không đọc được tài khoản dịch vụ của placetflow-users."
want=(view-clients manage-clients)
roles=()
for r in "${want[@]}"; do role=$(get "/clients/$rm_id/roles/$r") || die "không đọc được vai trò $r."; roles+=("$role"); done
# Adding a role the account already has changes nothing.
printf '%s\n' "${roles[@]}" | jq -s . | curl -sf -X POST "${A[@]}" -d @- "$R/users/$sa/role-mappings/clients/$rm_id" >/dev/null \
  || die "Keycloak từ chối gán ${want[*]}."
# Read back: a grant that left out one of the roles is a failure too.
have=$(get "/users/$sa/role-mappings/clients/$rm_id" | jq -r '.[].name') || die "không đọc lại được vai trò đã gán."
for r in "${want[@]}"; do grep -qx "$r" <<<"$have" || die "placetflow-users vẫn thiếu vai trò $r."; done
echo "Đã cấp quyền quản lý client plugin cho placetflow-users."
