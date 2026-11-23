#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Passkey step-up: a process step can ask Keycloak for acr "passkey" (LoA 2); normal sign-in stays acr "pw" (LoA 1).
# Sets the realm's acr.loa.map, the passwordless WebAuthn policy and required action, and a copy of the built-in browser
# flow (placetflow-buoc-them) whose forms part is two conditional levels, then binds it. Safe to run again; every step
# prints one line. --undo only rebinds the built-in browser flow (the copy stays). Run by scripts/up.sh.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
./scripts/init-env.sh >/dev/null
set -a; . ./.env; set +a
export COMPOSE_PATH_SEPARATOR=:
realm=placetflow flow=placetflow-buoc-them
building=
drop_flow() { # a half-built copy must never stay (or be bound)
  id=$(kc get authentication/flows -r "$realm" | jq -r --arg f "$flow" '.[] | select(.alias == $f) | .id') || return 0
  [ -z "$id" ] || kc delete "authentication/flows/$id" -r "$realm" >/dev/null 2>&1 || true
}
die() { echo "Chưa bật được passkey: $1" >&2; [ -z "$building" ] || drop_flow; exit 1; }
# kcadm runs inside the keycloak container (the compose project of this checkout); the admin password never leaves it.
kc() { docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh "$@" </dev/null 2> >(sed '/^$/d;/^Created new /d' >&2) | sed '/^$/d'; }
[ "$(docker compose config --format json | jq -r .name)" = "$(grep -m1 '^COMPOSE_PROJECT_NAME=' .env | cut -d= -f2)" ] \
  || die "dự án compose không khớp COMPOSE_PROJECT_NAME trong .env."
echo "Keycloak của dự án compose: $(docker compose config --format json | jq -r .name) (realm $realm)"
docker compose exec -T keycloak sh -c '/opt/keycloak/bin/kcadm.sh config credentials --server http://localhost:8080/auth --realm master --user admin --password "$KC_BOOTSTRAP_ADMIN_PASSWORD"' >/dev/null 2>&1 \
  || die "không đăng nhập được Keycloak quản trị (Keycloak đã chạy chưa?)."
bound() { kc get "realms/$realm" --fields browserFlow | jq -er .browserFlow; }

if [ "${1:-}" = "--undo" ]; then
  [ "$(bound)" = browser ] && { echo "Luồng đăng nhập đã là browser: không đổi."; exit 0; }
  kc update "realms/$realm" -s browserFlow=browser || die "không đổi được luồng đăng nhập."
  echo "Đã trả luồng đăng nhập về browser. Luồng $flow vẫn còn; chạy lại ./scripts/setup-passkey.sh để bật lại."
  exit 0
fi
[ $# -eq 0 ] || die "tham số không hợp lệ: ${1} (chỉ nhận --undo)."

# Realm attribute and WebAuthn passwordless policy: one read, then update only what differs.
cur=$(kc get "realms/$realm") || die "không đọc được realm $realm."
changes=()
[ "$(jq -r '.attributes["acr.loa.map"] // ""' <<<"$cur" | jq -c . 2>/dev/null || true)" = '{"pw":1,"passkey":2}' ] \
  || changes+=(-s 'attributes."acr.loa.map"="{\"pw\":1,\"passkey\":2}"')
for kv in webAuthnPolicyPasswordlessRpEntityName=PlacetFlow webAuthnPolicyPasswordlessUserVerificationRequirement=required \
  webAuthnPolicyPasswordlessRequireResidentKey=Yes; do
  [ "$(jq -r --arg k "${kv%%=*}" '.[$k] // ""' <<<"$cur")" = "${kv#*=}" ] || changes+=(-s "$kv")
done
if [ ${#changes[@]} -gt 0 ]; then
  kc update "realms/$realm" "${changes[@]}" || die "Keycloak từ chối cập nhật realm."
  echo "Đã đặt bản đồ mức xác thực (pw=1, passkey=2) và chính sách passkey (PlacetFlow, bắt buộc xác minh người dùng)."
else
  echo "Bản đồ mức xác thực và chính sách passkey: không đổi."
fi

# Required action: enabled so the user can register a passkey, not default so nobody is forced to.
ra=$(kc get authentication/required-actions/webauthn-register-passwordless -r "$realm") || die "không đọc được thao tác đăng ký passkey."
if [ "$(jq -r '"\(.enabled) \(.defaultAction)"' <<<"$ra")" = "true false" ]; then
  echo "Thao tác đăng ký passkey: không đổi."
else
  kc update authentication/required-actions/webauthn-register-passwordless -r "$realm" -s enabled=true -s defaultAction=false \
    || die "không bật được thao tác đăng ký passkey."
  echo "Đã bật thao tác đăng ký passkey."
fi

# Flow: copy of the built-in browser flow, its forms part replaced by loa1 (password) and loa2 (passkey).
if kc get authentication/flows -r "$realm" | jq -e --arg f "$flow" 'any(.[]; .alias == $f)' >/dev/null; then
  ex=$(kc get "authentication/flows/$flow/executions" -r "$realm") || die "không đọc được luồng $flow."
  if jq -e '[.[].displayName] | (index("loa1") != null) and (index("loa2") != null)' <<<"$ex" >/dev/null; then
    echo "Luồng $flow: không đổi."
  else
    echo "Cảnh báo: luồng $flow đã có nhưng đã bị sửa (thiếu loa1 hoặc loa2); giữ nguyên, không tạo lại." >&2
  fi
else
  building=1; trap 'die "lỗi khi dựng luồng $flow."' ERR
  kc create authentication/flows/browser/copy -r "$realm" -s newName="$flow" || die "không tạo được luồng $flow."
  forms="$flow%20forms"
  # Drop the password form and the OTP subflow of the copy (deleting a subflow execution removes its children).
  kc get "authentication/flows/$forms/executions" -r "$realm" \
    | jq -r '.[] | select(.level == 0 and (.displayName == "Username Password Form" or (.displayName | endswith("Browser - Conditional OTP")))) | .id' \
    | while read -r id; do kc delete "authentication/executions/$id" -r "$realm"; done
  for lvl in 1 2; do
    kc create "authentication/flows/$forms/executions/flow" -r "$realm" -s alias="loa$lvl" -s type=basic-flow >/dev/null \
      || die "không tạo được nhánh loa$lvl."
    kc create "authentication/flows/loa$lvl/executions/execution" -r "$realm" -s provider=conditional-level-of-authentication >/dev/null \
      || die "không thêm được điều kiện mức $lvl."
    last=$([ $lvl = 1 ] && echo auth-username-password-form || echo webauthn-authenticator-passwordless)
    kc create "authentication/flows/loa$lvl/executions/execution" -r "$realm" -s provider=$last >/dev/null \
      || die "không thêm được bước xác thực mức $lvl."
  done
  for lvl in 1 2; do
    ex=$(kc get "authentication/flows/loa$lvl/executions" -r "$realm")
    cond=$(jq -r '.[] | select(.providerId == "conditional-level-of-authentication") | .id' <<<"$ex")
    other=$(jq -r '.[] | select(.providerId != "conditional-level-of-authentication") | .id' <<<"$ex")
    fid=$(kc get "authentication/flows/$forms/executions" -r "$realm" | jq -r --arg a "loa$lvl" '.[] | select(.displayName == $a) | .id')
    kc update "authentication/flows/$forms/executions" -r "$realm" -b "{\"id\":\"$fid\",\"requirement\":\"CONDITIONAL\"}"
    # Same priority keeps Keycloak's own order, so set it: the condition must be evaluated first.
    kc update "authentication/flows/loa$lvl/executions" -r "$realm" -b "{\"id\":\"$cond\",\"requirement\":\"REQUIRED\",\"priority\":0}"
    kc update "authentication/flows/loa$lvl/executions" -r "$realm" -b "{\"id\":\"$other\",\"requirement\":\"REQUIRED\",\"priority\":10}"
    age=$([ $lvl = 1 ] && echo 36000 || echo 0)
    kc create "authentication/executions/$cond/config" -r "$realm" \
      -b "{\"alias\":\"loa$lvl-cond\",\"config\":{\"loa-condition-level\":\"$lvl\",\"loa-max-age\":\"$age\"}}" >/dev/null \
      || die "không đặt được điều kiện mức $lvl."
  done
  trap - ERR; building=
  echo "Đã tạo luồng $flow (đăng nhập bằng mật khẩu mức 1, passkey mức 2)."
fi

if [ "$(bound)" = "$flow" ]; then
  echo "Luồng đăng nhập của realm: không đổi."
else
  kc update "realms/$realm" -s browserFlow="$flow" || die "không gắn được luồng $flow."
  echo "Đã gắn luồng $flow làm luồng đăng nhập của realm."
fi
