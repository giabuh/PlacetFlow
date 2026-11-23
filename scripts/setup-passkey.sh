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
# A half-built copy must never stay (or be bound). Fails (non-zero) when it cannot be removed.
drop_flow() {
  local list id
  list=$(kc get authentication/flows -r "$realm") || return 1
  id=$(jq -r --arg f "$flow" '.[] | select(.alias == $f) | .id' <<<"$list") || return 1
  [ -z "$id" ] || kc delete "authentication/flows/$id" -r "$realm" >/dev/null || return 1
  # Subflow names carry the flow name, so a leftover of an interrupted build is ours to remove.
  list=$(kc get authentication/flows -r "$realm") || return 1
  for id in $(jq -r --arg f "$flow " '.[] | select(.alias | startswith($f)) | .id' <<<"$list"); do
    kc delete "authentication/flows/$id" -r "$realm" >/dev/null || return 1
  done
}
die() {
  trap - ERR INT TERM
  echo "Chưa bật được passkey: $1" >&2
  if [ -n "$building" ]; then
    building=
    drop_flow || echo "Không xóa được luồng dở dang $flow: chạy ./scripts/setup-passkey.sh --undo rồi chạy lại." >&2
  fi
  exit 1
}
# kcadm runs inside the keycloak container of the compose project of this checkout; the admin password never leaves it.
kc() { docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh "$@" </dev/null 2> >(sed '/^$/d;/^Created new /d' >&2) | sed '/^$/d'; }
case "${1:-}" in
  ""|--undo) [ $# -le 1 ] || die "chỉ nhận một tham số (--undo).";;
  *) die "tham số không hợp lệ: $1 (chỉ nhận --undo).";;
esac
project=$(docker compose config --format json | jq -er .name) || die "không đọc được cấu hình compose."
echo "Keycloak của dự án compose $project (quản trị ${KEYCLOAK_ADMIN_URL:-http://127.0.0.1:${KEYCLOAK_ADMIN_PORT:-8081}/auth}), realm $realm"
docker compose exec -T keycloak sh -c '/opt/keycloak/bin/kcadm.sh config credentials --server http://localhost:8080/auth --realm master --user admin --password "$KC_BOOTSTRAP_ADMIN_PASSWORD"' >/dev/null 2>&1 \
  || die "không đăng nhập được Keycloak quản trị (Keycloak đã chạy chưa?)."
bound() { kc get "realms/$realm" --fields browserFlow | jq -er .browserFlow; }

if [ "${1:-}" = "--undo" ]; then
  [ "$(bound)" = browser ] && { echo "Luồng đăng nhập đã là browser: không đổi."; exit 0; }
  kc update "realms/$realm" -s browserFlow=browser || die "không đổi được luồng đăng nhập."
  echo "Đã trả luồng đăng nhập về browser. Luồng $flow vẫn còn; chạy lại ./scripts/setup-passkey.sh để bật lại."
  exit 0
fi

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

# Flow: copy of the built-in browser flow, its forms part replaced by "<flow> loa1" (password, then OTP for users who have it) and
# "<flow> loa2" (passkey). The exact shape every part must have, as [level, provider or alias, requirement] under "<flow> forms":
want_shape=$(jq -nc --arg f "$flow" '[[1,"\($f) loa1","CONDITIONAL"],[2,"conditional-level-of-authentication","REQUIRED"],[2,"auth-username-password-form","REQUIRED"],
  [2,"\($f) loa1-otp","CONDITIONAL"],[3,"conditional-user-configured","REQUIRED"],[3,"auth-otp-form","REQUIRED"],
  [1,"\($f) loa2","CONDITIONAL"],[2,"conditional-level-of-authentication","REQUIRED"],[2,"webauthn-authenticator-passwordless","REQUIRED"]]')
# Prints "ok", or why the flow is wrong. Condition configs that drifted are fixed on the way (and reported).
check_flow() {
  local ex shape id want got
  ex=$(kc get "authentication/flows/$flow/executions" -r "$realm") || die "không đọc được luồng $flow."
  shape=$(jq -c --arg forms "$flow forms" '
    (map(.level == 0 and .displayName == $forms) | index(true)) as $i
    | if $i == null then [] else .[$i+1:] end | (map(.level == 0) | index(true)) as $end
    | (if $end == null then . else .[:$end] end) | map([.level, (.providerId // .displayName), .requirement])' <<<"$ex")
  [ "$(jq -c . <<<"$want_shape")" = "$shape" ] || { echo "cấu trúc khác mong đợi"; return; }
  jq -e --arg forms "$flow forms" '[.[] | select(.level == 0) | [(.providerId // .displayName), .requirement]] as $t
    | ($t | index([["auth-cookie", "ALTERNATIVE"]])) != null and ($t | index([["identity-provider-redirector", "ALTERNATIVE"]])) != null
      and ($t | index([[$forms, "ALTERNATIVE"]])) != null' <<<"$ex" >/dev/null \
    || { echo "cookie, chuyển hướng nhà cung cấp danh tính hoặc nhánh forms sai hoặc thiếu"; return; }
  for lvl in 1 2; do
    want="{\"loa-condition-level\":\"$lvl\",\"loa-max-age\":\"$([ $lvl = 1 ] && echo 36000 || echo 0)\"}"
    # the condition executions come in order: loa1's first, loa2's second
    id=$(jq -r --argjson n $((lvl - 1)) '[.[] | select(.providerId == "conditional-level-of-authentication")][$n].authenticationConfig // ""' <<<"$ex")
    [ -n "$id" ] || { echo "điều kiện mức $lvl chưa có cấu hình"; return; }
    got=$(kc get "authentication/config/$id" -r "$realm") || die "không đọc được cấu hình điều kiện mức $lvl."
    if [ "$(jq -c '.config | {"loa-condition-level", "loa-max-age"}' <<<"$got")" != "$want" ]; then
      kc update "authentication/config/$id" -r "$realm" -b "$(jq -c --argjson w "$want" '.config = ((.config // {}) + $w)' <<<"$got")" \
        || die "không sửa được cấu hình điều kiện mức $lvl."
      echo "Đã sửa cấu hình điều kiện mức $lvl về loa-condition-level=$lvl, loa-max-age=$(jq -r '."loa-max-age"' <<<"$want")." >&2
    fi
  done
  echo ok
}

build_flow() {
  local forms="$flow%20forms" lvl ex cond other fid id last age
  building=1; trap 'die "lỗi hoặc bị ngắt khi dựng luồng $flow."' ERR INT TERM
  kc create authentication/flows/browser/copy -r "$realm" -s newName="$flow" || die "không tạo được luồng $flow."
  # Drop the password form and the OTP subflow of the copy (deleting a subflow execution removes its children).
  for id in $(kc get "authentication/flows/$forms/executions" -r "$realm" \
    | jq -r '.[] | select(.level == 0 and (.displayName == "Username Password Form" or (.displayName | endswith("Browser - Conditional OTP")))) | .id'); do
    kc delete "authentication/executions/$id" -r "$realm"
  done
  for lvl in 1 2; do
    kc create "authentication/flows/$forms/executions/flow" -r "$realm" -s alias="$flow loa$lvl" -s type=basic-flow >/dev/null || die "không tạo được nhánh loa$lvl."
    kc create "authentication/flows/$flow%20loa$lvl/executions/execution" -r "$realm" -s provider=conditional-level-of-authentication >/dev/null \
      || die "không thêm được điều kiện mức $lvl."
    last=$([ $lvl = 1 ] && echo auth-username-password-form || echo webauthn-authenticator-passwordless)
    kc create "authentication/flows/$flow%20loa$lvl/executions/execution" -r "$realm" -s provider=$last >/dev/null || die "không thêm được bước xác thực mức $lvl."
  done
  # Same OTP behaviour as the built-in browser flow: asked only of users who have an authenticator app.
  kc create "authentication/flows/$flow%20loa1/executions/flow" -r "$realm" -s alias="$flow loa1-otp" -s type=basic-flow >/dev/null || die "không tạo được nhánh OTP."
  for last in conditional-user-configured auth-otp-form; do
    kc create "authentication/flows/$flow%20loa1-otp/executions/execution" -r "$realm" -s provider=$last >/dev/null || die "không thêm được bước OTP."
  done
  req() { kc update "authentication/flows/$1/executions" -r "$realm" -b "{\"id\":\"$2\",\"requirement\":\"$3\",\"priority\":$4}"; }
  id_of() { kc get "authentication/flows/$1/executions" -r "$realm" | jq -r --arg k "$2" '[.[] | select(.providerId == $k or .displayName == $k)][0].id'; }
  for lvl in 1 2; do
    # Equal priorities keep Keycloak's own order, so set them: the condition must be evaluated first.
    req "$forms" "$(id_of "$forms" "$flow loa$lvl")" CONDITIONAL $lvl
    cond=$(id_of "$flow%20loa$lvl" conditional-level-of-authentication)
    req "$flow%20loa$lvl" "$cond" REQUIRED 0
    last=$([ $lvl = 1 ] && echo auth-username-password-form || echo webauthn-authenticator-passwordless)
    req "$flow%20loa$lvl" "$(id_of "$flow%20loa$lvl" $last)" REQUIRED 10
    age=$([ $lvl = 1 ] && echo 36000 || echo 0)
    kc create "authentication/executions/$cond/config" -r "$realm" \
      -b "{\"alias\":\"$flow loa$lvl-cond\",\"config\":{\"loa-condition-level\":\"$lvl\",\"loa-max-age\":\"$age\"}}" >/dev/null || die "không đặt được điều kiện mức $lvl."
  done
  req "$flow%20loa1" "$(id_of "$flow%20loa1" "$flow loa1-otp")" CONDITIONAL 20
  req "$flow%20loa1-otp" "$(id_of "$flow%20loa1-otp" conditional-user-configured)" REQUIRED 0
  req "$flow%20loa1-otp" "$(id_of "$flow%20loa1-otp" auth-otp-form)" REQUIRED 10
  trap - ERR INT TERM; building=
}

# A built flow is bound only after it reads back as the exact shape; otherwise it is removed and the realm keeps its flow.
verify_built() {
  local v
  building=1
  v=$(check_flow)
  [ "$v" = ok ] || die "luồng $flow vừa dựng không đúng ($v); đã xóa, realm giữ luồng hiện tại."
  building=
}

flows=$(kc get authentication/flows -r "$realm") || die "không đọc được danh sách luồng đăng nhập."
if jq -e --arg f "$flow" 'any(.[]; .alias == $f)' <<<"$flows" >/dev/null; then
  verdict=$(check_flow)
  if [ "$verdict" = ok ]; then
    echo "Luồng $flow: không đổi."
  elif [ "$(bound)" = "$flow" ]; then
    die "luồng $flow đang dùng nhưng sai ($verdict); không tự sửa. Chạy ./scripts/setup-passkey.sh --undo rồi kiểm tra lại luồng trong trang quản trị Keycloak (chạy lại script sau --undo sẽ dựng lại luồng và bỏ mọi sửa tay)."
  else
    echo "Luồng $flow có sẵn nhưng sai ($verdict): xóa và dựng lại." >&2
    drop_flow || die "không xóa được luồng $flow cũ."
    build_flow; verify_built
    echo "Đã dựng lại luồng $flow."
  fi
else
  build_flow; verify_built
  echo "Đã tạo luồng $flow (mật khẩu, kèm OTP nếu có, là mức 1; passkey là mức 2)."
fi

if [ "$(bound)" = "$flow" ]; then
  echo "Luồng đăng nhập của realm: không đổi."
else
  kc update "realms/$realm" -s browserFlow="$flow" || die "không gắn được luồng $flow."
  echo "Đã gắn luồng $flow làm luồng đăng nhập của realm."
fi
