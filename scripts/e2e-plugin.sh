#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# End-to-end check of the plugin framework with the sample plugin plugins/mst-check: install it through the admin API, run it as a
# container, deploy the example process and run two requests through it (a valid and an invalid tax code). Safe to run again.
# It writes PLUGIN_MST_SECRET into the .env of the checkout this script sits in.
set -euo pipefail
# Also on Git Bash for Windows: jq.exe ends lines with CRLF, which breaks exact matches of what it prints.
jq() { command jq "$@" | tr -d '\r'; }
cd "$(dirname "$0")/.."
export COMPOSE_PATH_SEPARATOR=:

# Also from inside $(...): the signal ends the main shell, so a failure prints one message and nothing else.
trap 'exit 1' TERM
die() { echo "LỖI: $*" >&2; kill -s TERM $$; exit 1; }
./scripts/up.sh >/dev/null || die "không khởi động được hệ thống (./scripts/up.sh lỗi)."
set -a; . ./.env; set +a
PUB=${PLACETFLOW_URL:-http://localhost:9080}
APP=$PUB/api
MANIFEST=plugins/mst-check/plugin.json
EXAMPLE=plugins/mst-check/example/kiem-tra-nha-cung-cap.bpmn20.xml
ROLE=phong-a   # the approval group the example hands the request to
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (cần $2, nhận được $3)"; fail=1; fi; }

token() {
  curl -sf "$PUB/auth/realms/placetflow/protocol/openid-connect/token" -d grant_type=password -d client_id=placetflow-web \
    -d "username=$1" --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r '.access_token // empty'
}
SYS=$(token qt.hethong) && [ -n "$SYS" ] || die "không đăng nhập được qt.hethong: script cần bản demo doanh nghiệp mặc định (realm-doanh-nghiep.json)."
PROC=$(token qt.quytrinh) && [ -n "$PROC" ] || die "không đăng nhập được qt.quytrinh: script cần bản demo doanh nghiệp mặc định (realm-doanh-nghiep.json), không chạy trên demo trường hay bản sạch."
# api TOKEN METHOD PATH [json]: prints the body; a 4xx or 5xx is an error with the server's own message.
api() {
  local out code
  out=$(curl -s -w '\n%{http_code}' -X "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' ${4:+--data-binary @-} "$APP$3" <<<"${4:-}") \
    || die "không gọi được $2 $3."
  code=${out##*$'\n'}
  [ "$code" -lt 400 ] || die "$2 $3 trả $code: $(jq -r '.message // .' <<<"${out%$'\n'*}")"
  printf '%s' "${out%$'\n'*}"
}
sql() { docker compose exec -T postgres psql -U postgres -Atc "$1" | tr -d '\r'; }

# --- 1. Install the manifest. A first install answers the client secret once; an existing client answers null (message), then it is renewed.
manifest=$(jq -c . "$MANIFEST") || die "$MANIFEST không đọc được."
preview=$(api "$SYS" POST /admin/plugins/preview "$(jq -nc --argjson m "$manifest" '{manifest:$m}')")
check "bản kê khai không có lỗi" 0 "$(jq '.problems | length' <<<"$preview")"
install=$(api "$SYS" POST /admin/plugins "$(jq -nc --argjson m "$manifest" '{manifest:$m}')")
check "plugin đã cài" mst-check "$(jq -r .plugin.id <<<"$install")"
secret=$(jq -r '.secret // empty' <<<"$install")
if [ -z "$secret" ]; then
  echo "Client plugin-mst-check đã có sẵn: cấp lại secret."
  secret=$(api "$SYS" POST /admin/plugins/mst-check/secret '{}' | jq -r '.secret // empty')
fi
[ -n "$secret" ] || die "không lấy được secret của client plugin-mst-check."
check "plugin đang bật" true "$(api "$SYS" POST /admin/plugins/mst-check/enable '{}' | jq -r .plugin.enabled)"

# --- 2. Give the secret to the plugin container and start it.
if grep -q '^PLUGIN_MST_SECRET=' .env; then sed -i "s|^PLUGIN_MST_SECRET=.*|PLUGIN_MST_SECRET=$secret|" .env
else { [ -z "$(tail -c1 .env)" ] || echo; echo "PLUGIN_MST_SECRET=$secret"; } >> .env; fi
export PLUGIN_MST_SECRET=$secret
case ",${COMPOSE_PROFILES:-}," in *,plugin-mst,*) ;; *) export COMPOSE_PROFILES=${COMPOSE_PROFILES:+$COMPOSE_PROFILES,}plugin-mst ;; esac
docker compose up -d --build --force-recreate plugin-mst || die "không chạy được dịch vụ plugin-mst."

# --- 3. The example names the group phong-a; the deploy refuses a group that does not exist.
if [ "$(api "$SYS" GET /roles | jq --arg r "$ROLE" '[.[] | select(.ma==$r)] | length')" = 0 ]; then
  api "$SYS" POST /role-admin '{"ten":"Phòng A","phong_ban":"Phòng A"}' >/dev/null
fi
check "nhóm duyệt $ROLE có trong hệ thống" 1 "$(api "$SYS" GET /roles | jq --arg r "$ROLE" '[.[] | select(.ma==$r)] | length')"
# A new process may only be handed to a group its uploader belongs to: qt.quytrinh manages for qt-tai-chinh in this demo.
MANAGER=qt-tai-chinh
pack=$(jq -n --arg n "$(basename "$EXAMPLE")" --rawfile c "$EXAMPLE" --arg g "$MANAGER" \
  '{files: [{name: $n, content: ($c | sub("<flowable:value>phong-a</flowable:value>"; "<flowable:value>\($g)</flowable:value>"))}]}') || die "$EXAMPLE không đọc được."
api "$PROC" POST /admin/processes "$pack" >/dev/null
def=$(api "$PROC" GET /processes | jq -r '.[] | select(.key=="kiem-tra-nha-cung-cap") | .id')
[ -n "$def" ] || die "quy trình kiem-tra-nha-cung-cap không có trong danh mục sau khi triển khai."

# --- 4. A valid and an invalid tax code.
run=$(date +%s)
start() { api "$PROC" POST /requests "$(jq -nc --arg p "$def" --arg t "NCC $1 ($run)" --arg m "$1" '{processId:$p, values:{tenNcc:$t, mst:$m}}')" | jq -r .process_instance_id; }
good=$(start 0300588569)
bad=$(start 0300588568)
state() { api "$PROC" GET /requests | jq -r --arg p "$1" '.[] | select(.process_instance_id==$p) | .status + "|" + (.done|tostring)'; }
for ((i = 0; i < 30; i++)); do   # 90 seconds
  g=$(state "$good"); b=$(state "$bad")
  [ "$g" = "Phòng A duyệt|false" ] && [ "$b" = "Từ chối|true" ] && break
  sleep 3
done
check "mã hợp lệ chờ ở bước duyệt" "Phòng A duyệt|false" "${g:-}"
check "mã sai bị từ chối" "Từ chối|true" "${b:-}"
[ "$fail" = 0 ] || { echo "Nhật ký dịch vụ plugin:"; docker compose logs --tail 20 plugin-mst >&2 || true; }

# --- 5. The run log: two done runs for these two requests.
done_runs=$(sql "SELECT count(*) FROM api.plugin_run WHERE plugin_id='mst-check' AND outcome='done' AND process_instance_id IN ('$good','$bad')")
check "nhật ký chạy có hai lần done" 2 "$done_runs"

[ "$fail" = 0 ] && echo "Mọi kiểm tra plugin đều đạt" || { echo "Có kiểm tra plugin không đạt" >&2; exit 1; }
