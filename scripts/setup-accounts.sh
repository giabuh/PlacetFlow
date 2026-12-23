#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Accounts that can be trusted, on a realm that already exists (a new one gets the same from the realm file, which is imported once):
#  1. A person's name and e-mail are changed by administrators only: whoever names themself could sign as somebody else.
#  2. Passwords have at least 8 characters and are neither the username nor the e-mail. Old passwords keep working until changed.
#  3. Ten wrong passwords lock the account for a minute, longer each time, never for good.
#  4. The e-mail that resets a password is in Vietnamese. Sending it stays off until an administrator sets it up (docs/guides/CONFIGURATION.md).
# A policy or a lock that an administrator set stays. scripts/up.sh runs it; it is safe to run again and never prints a secret.
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/init-env.sh >/dev/null
set -a; . ./.env; set +a
kc=${KEYCLOAK_ADMIN_URL:-http://127.0.0.1:${KEYCLOAK_ADMIN_PORT:-8081}/auth}
R=$kc/admin/realms/placetflow
die() { echo "Chưa đặt được quy định tài khoản: $1" >&2; exit 1; }
token=$(curl -sf -d grant_type=password -d client_id=admin-cli -d username=admin \
  --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" "$kc/realms/master/protocol/openid-connect/token" | jq -er .access_token) \
  || die "không đăng nhập được Keycloak quản trị (Keycloak đã chạy chưa?)."
A=(-H "Authorization: Bearer $token" -H 'Content-Type: application/json')

# Only what is missing is sent: Keycloak leaves the realm fields that are absent as they are. 30 is Keycloak's own number of tries.
realm=$(curl -sf "${A[@]}" "$R") || die "không đọc được realm placetflow."
change=$(jq -c '
  (if .bruteForceProtected != true or .failureFactor == 30 then {bruteForceProtected: true, permanentLockout: false, failureFactor: 10,
    waitIncrementSeconds: 60, maxFailureWaitSeconds: 900, maxDeltaTimeSeconds: 43200, quickLoginCheckMilliSeconds: 1000, minimumQuickLoginWaitSeconds: 60} else {} end)
  + (if (.passwordPolicy // "") == "" then {passwordPolicy: "length(8) and notUsername and notEmail"} else {} end)
  + (if (.emailTheme // "") == "" then {emailTheme: "placetflow"} else {} end)' <<<"$realm")
if [ "$change" = "{}" ]; then
  echo "Quy định mật khẩu, khóa tạm và email: không đổi."
else
  curl -sf -X PUT "${A[@]}" -d "$change" "$R" >/dev/null || die "Keycloak từ chối quy định mật khẩu."
  echo "Đã đặt quy định mật khẩu, khóa tạm khi nhập sai nhiều lần và email tiếng Việt."
fi

profile=$(curl -sf "${A[@]}" "$R/users/profile") || die "không đọc được hồ sơ người dùng."
locked=$(jq -c '.attributes |= map(if .name == "firstName" or .name == "lastName" or .name == "email" then .permissions.edit = ["admin"] else . end)' <<<"$profile")
if [ "$locked" = "$(jq -c . <<<"$profile")" ]; then
  echo "Họ tên và email chỉ người quản trị sửa được: không đổi."
else
  curl -sf -X PUT "${A[@]}" -d "$locked" "$R/users/profile" >/dev/null || die "Keycloak từ chối khóa họ tên."
  echo "Từ nay chỉ người quản trị sửa được họ tên và email."
fi
