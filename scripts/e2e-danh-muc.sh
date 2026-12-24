#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# End-to-end check of the community plugin catalog on the isolated stack (compose project placetflow-thu): a throwaway signed catalog is
# served over http by a throwaway container, then mst-check is installed from it, updated, revoked (the plugin switches itself off), taken
# over from an offline bundle (refused until replaceSource), and uninstalled. Needs a .env of its own with COMPOSE_PROJECT_NAME=placetflow-thu
# and an override that publishes the gateway on 19080 and Keycloak on 127.0.0.1:18082 (ports: !override).
# Catalog settings go to the app through the environment of this script only (no tracked file and no .env change); on exit the app is
# recreated without them. Optional: SHOTS=<dir> also takes screenshots of the extensions page (needs PLAYWRIGHT_DIR, see e2e-danh-muc-anh.mts).
# Never run it against the main stack: it refuses any project but placetflow-thu.
set -euo pipefail
jq() { command jq "$@" | tr -d '\r'; }
cd "$(dirname "$0")/.."
export COMPOSE_PATH_SEPARATOR=:

die() { echo "LỖI: $*" >&2; exit 1; }
[ -f .env ] || die "thiếu .env của stack thử (COMPOSE_PROJECT_NAME=placetflow-thu, xem đầu tệp này)."
set -a; . ./.env; set +a
[ "$(docker compose config --format json | jq -r .name)" = placetflow-thu ] || die "compose không trỏ tới dự án placetflow-thu: dừng, không đụng vào stack chính."
PUB=${PLACETFLOW_URL:-http://localhost:19080}
case "$PUB" in *:9080*) die "PLACETFLOW_URL trỏ tới stack chính ($PUB).";; esac
APP=$PUB/api
KC=${KC_ADMIN_URL:-http://127.0.0.1:18082/auth}
# Accounts of the default demo realm; a stack loaded with another company sets these.
ADMIN_USER=${E2E_ADMIN_USER:-qt.hethong}
STAFF_USER=${E2E_STAFF_USER:-nv.mkt}
PLUGIN=mst-check
RUN=$(date +%s)
CNAME=e2e-danh-muc-$RUN
CATURL=http://$CNAME:8000/index.json
TMP=$(mktemp -d)
CAT=$TMP/cat; CAT2=$TMP/cat2
OVERRIDDEN=0
CODE=; BODY=

sql() { docker compose exec -T postgres psql -U postgres -Atc "$1" | tr -d '\r'; }
token() {
  curl -sf "$PUB/auth/realms/placetflow/protocol/openid-connect/token" -d grant_type=password -d client_id=placetflow-web \
    -d "username=$1" --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r '.access_token // empty'
}
# req TOKEN METHOD PATH [json | @file]: sets CODE and BODY; never exits on a 4xx.
req() {
  local out
  out=$(curl -s -w '\n%{http_code}' -X "$2" -H "Authorization: Bearer $1" ${4:+-H 'Content-Type: application/json' --data-binary "$4"} "$APP$3") || die "không gọi được $2 $3."
  CODE=${out##*$'\n'}; BODY=${out%$'\n'*}
}
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (cần $2, nhận được $3)" >&2; echo "     phản hồi: ${BODY:0:300}" >&2; exit 1; fi; }
# call NAME CODE TOKEN METHOD PATH [body]: one request whose status must be CODE.
call() { req "$3" "$4" "$5" "${6:-}"; check "$1: HTTP" "$2" "$CODE"; }
field() { check "$1" "$3" "$(jq -r "$2" <<<"$BODY")"; }
# state VERSION CATALOG-PREFIX: the catalog state of mst-check@VERSION in the last catalog answer.
state() { jq -r --arg v "$1" --arg c "$2" '[.entries[] | select(.id=="mst-check" and .version==$v and (.catalog.url | startswith($c)))][0].state // "-"' <<<"$BODY"; }
publish() { node scripts/plugin-ky.mts build "$1" >/dev/null && node scripts/plugin-ky.mts sign "$1" "$KEYFILE" >/dev/null || die "không dựng hoặc ký được danh mục $1."; sleep 1; }
addversion() { mkdir -p "$1/plugins/$PLUGIN/$2"; jq --arg v "$2" '.version=$v' "$CAT/plugins/$PLUGIN/1.0.0/plugin.json" > "$1/plugins/$PLUGIN/$2/plugin.json"; }
shots() { [ -n "${SHOTS:-}" ] || return 0; node scripts/e2e-danh-muc-anh.mts "$SHOTS" "$@" || die "chụp màn hình lỗi ($1)."; }
kc_clients() {
  local t
  t=$(curl -sf "$KC/realms/master/protocol/openid-connect/token" -d grant_type=password -d client_id=admin-cli -d username=admin \
    --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" | jq -r .access_token) || die "không đăng nhập được Keycloak admin ($KC)."
  curl -sf -H "Authorization: Bearer $t" "$KC/admin/realms/placetflow/clients?clientId=plugin-$PLUGIN" | jq length
}
# Switches the plugin off and uninstalls it if it is installed; used before and after the scenario.
uninstall_if_present() {
  local t; t=$(token "$ADMIN_USER") || return 1
  [ -n "$t" ] || return 1
  req "$t" GET /admin/plugins
  [ "$CODE" = 200 ] || return 1
  [ "$(jq --arg p "$PLUGIN" '[.[] | select(.id==$p)] | length' <<<"$BODY")" -gt 0 ] || return 0
  req "$t" POST "/admin/plugins/$PLUGIN/disable" '{}'
  req "$t" DELETE "/admin/plugins/$PLUGIN"
  [ "$CODE" = 200 ]
}
cleanup() {
  local rc=$?
  trap - EXIT; set +e
  uninstall_if_present || echo "CẢNH BÁO: chưa gỡ được plugin $PLUGIN; hãy gỡ tay trong trang quản trị Plugin." >&2
  if [ "$OVERRIDDEN" = 1 ]; then docker compose up -d --wait app >/dev/null 2>&1 || echo "CẢNH BÁO: chưa dựng lại được app với cấu hình thường." >&2; fi
  docker rm -f "$CNAME" >/dev/null 2>&1
  sql "DELETE FROM api.plugin_catalog WHERE url = '$CATURL' OR url LIKE 'bundle:Danh mục thử $RUN%'" >/dev/null 2>&1
  rm -rf "$TMP"
  [ "$rc" = 0 ] && echo "Mọi kiểm tra danh mục plugin đều đạt" || echo "Danh mục plugin: có bước không đạt" >&2
  exit "$rc"
}
trap cleanup EXIT

# --- 0. Accounts, and a clean start (an earlier run or e2e-plugin.sh may have left the plugin installed).
SYS=$(token "$ADMIN_USER") && [ -n "$SYS" ] || die "không đăng nhập được $ADMIN_USER: cần stack thử đang chạy (xem đầu tệp này)."
NV=$(token "$STAFF_USER") && [ -n "$NV" ] || die "không đăng nhập được $STAFF_USER."
uninstall_if_present || die "không gỡ được plugin $PLUGIN đang có sẵn (còn quy trình dùng nó?): gỡ tay rồi chạy lại."

# --- 1. Throwaway key and signed catalog (1.0.0), served by a throwaway container on the stack network, then the app reads it.
KEYS=$TMP/keys
trusted=$(node scripts/plugin-ky.mts keygen "$KEYS") || die "không tạo được khoá thử."
trusted=${trusted#PLUGIN_TRUSTED_KEYS=}
KEYFILE=$(ls "$KEYS"/*.key)
mkdir -p "$CAT/plugins/$PLUGIN/1.0.0"
cp catalog/plugins/$PLUGIN/1.0.0/plugin.json "$CAT/plugins/$PLUGIN/1.0.0/plugin.json"
echo '[]' > "$CAT/revoked.json"
jq -n --arg n "Danh mục thử $RUN" '{name:$n, author:{name:"Nhóm thử"}, trust:"da-kiem"}' > "$CAT/catalog.json"
publish "$CAT"
docker run -d --name "$CNAME" --network "${COMPOSE_PROJECT_NAME:-placetflow-thu}_default" -v "$CAT":/srv:ro -w /srv python:3.12-slim python -m http.server 8000 >/dev/null || die "không chạy được container phục vụ danh mục."
for i in $(seq 20); do
  docker exec "$CNAME" python -c "import urllib.request as u; u.urlopen('http://localhost:8000/index.json')" 2>/dev/null && break
  [ "$i" = 20 ] && die "container danh mục không trả lời."; sleep 1
done
OVERRIDDEN=1
PLUGIN_CATALOGS=$CATURL PLUGIN_TRUSTED_KEYS=$trusted PLUGIN_CATALOG_HTTP_HOSTS=$CNAME docker compose up -d --wait app >/dev/null || die "không dựng lại được app với danh mục thử."
for i in $(seq 30); do SYS=$(token "$ADMIN_USER") && [ -n "$SYS" ] && req "$SYS" GET /admin/plugins && [ "$CODE" = 200 ] && break; [ "$i" = 30 ] && die "app không trả lời sau khi dựng lại."; sleep 2; done
NV=$(token "$STAFF_USER")

# --- 2. The catalog is listed: signature accepted, mst-check not installed yet.
call "người không phải quản trị bị chặn" 403 "$NV" GET /admin/plugins/catalog
call "danh mục thử được đọc" 200 "$SYS" GET /admin/plugins/catalog
# By address: a stack that ran other catalog tests keeps their stored catalogs.
field "danh mục có địa chỉ đã cấu hình" "[.catalogs[] | select(.url==\"$CATURL\")][0].url" "$CATURL"
field "danh mục không báo lỗi" "[.catalogs[] | select(.url==\"$CATURL\")][0].error // \"none\"" none
field "danh mục có 1 mục" '.entries | length' 1
check "trạng thái mst-check 1.0.0" chua-cai "$(state 1.0.0 http)"
field "độ tin cậy ghi theo danh mục" '.entries[0].trust' da-kiem
shots chua-cai "Có thể thêm"

# --- 3. Preview, then install from the catalog.
call "xem trước bản cài" 200 "$SYS" POST /admin/plugins/catalog/preview "$(jq -nc --arg u "$CATURL" '{id:"mst-check",version:"1.0.0",catalog:$u}')"
field "xem trước không có lỗi" '.problems | length' 0
field "xem trước nêu khoá ký" '.catalog.keyId | length > 0' true
call "cài từ danh mục" 200 "$SYS" POST /admin/plugins/catalog/install "$(jq -nc --arg u "$CATURL" '{id:"mst-check",version:"1.0.0",catalog:$u}')"
field "plugin đã cài" .plugin.id mst-check
field "phiên bản 1.0.0" .plugin.version 1.0.0
field "nguồn là danh mục" .plugin.source.kind catalog
field "nguồn ghi địa chỉ danh mục" .plugin.source.url "$CATURL"
field "plugin đang bật" .plugin.enabled true
field "có lệnh chạy plugin" '.run | type' object
check "client Keycloak plugin-$PLUGIN đã có" 1 "$(kc_clients)"
call "danh mục sau khi cài" 200 "$SYS" GET /admin/plugins/catalog
check "trạng thái sau khi cài" da-cai "$(state 1.0.0 http)"

# --- 4. Publish 1.0.1: the update is offered, then applied; an older version is refused.
addversion "$CAT" 1.0.1
publish "$CAT"
call "làm mới danh mục" 200 "$SYS" POST /admin/plugins/catalog/refresh '{}'
field "làm mới không lỗi" '[.results[] | select(.ok == false)] | length' 0
check "1.0.1 có bản mới" co-ban-moi "$(state 1.0.1 http)"
field "ghi phiên bản đang dùng" '[.entries[] | select(.version=="1.0.1")][0].installedVersion' 1.0.0
shots co-ban-moi "Cập nhật"
call "cập nhật lên 1.0.1" 200 "$SYS" POST /admin/plugins/catalog/install "$(jq -nc --arg u "$CATURL" '{id:"mst-check",version:"1.0.1",catalog:$u}')"
field "đã lên 1.0.1" .plugin.version 1.0.1
field "vẫn bật sau cập nhật" .plugin.enabled true
call "không cài bản cũ hơn" 409 "$SYS" POST /admin/plugins/catalog/install "$(jq -nc --arg u "$CATURL" '{id:"mst-check",version:"1.0.0",catalog:$u}')"

# --- 5. Revoke 1.0.1 (a version is revoked by dropping it from plugins/ and listing it in revoked.json): the refresh switches the
# installed plugin off and says why; it cannot be switched on or installed again.
# Run logs are kept across uninstalls, so count the revocations before and after instead of expecting exactly one.
revoked_runs() { sql "SELECT count(*) FROM api.plugin_run WHERE plugin_id='mst-check' AND job_id='thu-hoi' AND outcome='rejected'"; }
RUNS0=$(revoked_runs)
cp "$CAT/plugins/$PLUGIN/1.0.1/plugin.json" "$TMP/m101.json"
rm -r "$CAT/plugins/$PLUGIN/1.0.1"
jq -n --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" '[{id:"mst-check",versions:["1.0.1"],reason:"lỗi kiểm tra mã số thuế (thử nghiệm)",at:$at}]' > "$CAT/revoked.json"
publish "$CAT"
call "làm mới sau khi thu hồi" 200 "$SYS" POST /admin/plugins/catalog/refresh '{}'
# The installed version stays listed, marked revoked by the catalog it came from.
check "1.0.1 hiện nhãn bị thu hồi" bi-thu-hoi "$(state 1.0.1 http)"
check "bản đang dùng 1.0.1 hơn bản 1.0.0 trong danh mục" cu-hon "$(state 1.0.0 http)"
call "danh sách plugin đã cài" 200 "$SYS" GET /admin/plugins
field "plugin tự tắt" '.[] | select(.id=="mst-check") | .enabled' false
field "lý do tắt ghi rõ" '.[] | select(.id=="mst-check") | .disabled_reason' "Bị thu hồi: lỗi kiểm tra mã số thuế (thử nghiệm)"
check "nhật ký chạy ghi thêm một lần thu hồi" $((RUNS0 + 1)) "$(revoked_runs)"
call "không bật lại bản bị thu hồi" 409 "$SYS" POST "/admin/plugins/$PLUGIN/enable" '{}'
call "không cài tay bản bị thu hồi" 400 "$SYS" POST /admin/plugins "$(jq -nc --slurpfile m "$TMP/m101.json" '{manifest:$m[0]}')"
field "thông báo nêu lý do thu hồi" '.message | startswith("Phiên bản này đã bị thu hồi")' true
shots bi-thu-hoi "Đã bị thu hồi"

# --- 6. Offline bundle of a second copy of the catalog (1.0.2 added): imported, it is "another source" for the installed plugin.
cp -r "$CAT" "$CAT2"
addversion "$CAT2" 1.0.2
publish "$CAT2"
node scripts/plugin-ky.mts bundle "$CAT2" "$TMP/bundle.json" >/dev/null || die "không dựng được gói ngoại tuyến."
call "nhập gói ngoại tuyến" 200 "$SYS" POST /admin/plugins/catalog/import "@$TMP/bundle.json"
BUNDLE=$(jq -r .catalog.url <<<"$BODY")
field "địa chỉ gói bắt đầu bằng bundle:" '.catalog.url | startswith("bundle:")' true
field "gói có 2 bản" .catalog.plugins 2
call "danh mục sau khi nhập gói" 200 "$SYS" GET /admin/plugins/catalog
check "1.0.2 trong gói là nguồn khác" nguon-khac "$(state 1.0.2 bundle:)"
check "1.0.0 trong gói cũng là nguồn khác" nguon-khac "$(state 1.0.0 bundle:)"
shots nguon-khac "Đang có"
shots thay-nguon "Đang có" dialog

# --- 7. Another source is refused until replaceSource: true; the plugin stays off through the swap and can then be switched on.
pick=$(jq -nc --arg u "$BUNDLE" '{id:"mst-check",version:"1.0.2",catalog:$u}')
call "xem trước nêu cảnh báo nguồn khác" 200 "$SYS" POST /admin/plugins/catalog/preview "$pick"
field "cảnh báo thay nguồn" '.warnings[0] | startswith("Tiện ích này đã cài từ nguồn khác")' true
call "cài từ nguồn khác bị từ chối" 400 "$SYS" POST /admin/plugins/catalog/install "$pick"
field "mã lỗi NGUON_KHAC" .code NGUON_KHAC
call "cài từ gói khi xác nhận thay nguồn" 200 "$SYS" POST /admin/plugins/catalog/install "$(jq -c '. + {replaceSource:true}' <<<"$pick")"
field "đã lên 1.0.2" .plugin.version 1.0.2
field "nguồn mới là gói" '.plugin.source.url | startswith("bundle:")' true
field "vẫn tắt sau khi thay nguồn" .plugin.enabled false
call "bật bản 1.0.2" 200 "$SYS" POST "/admin/plugins/$PLUGIN/enable" '{}'
field "plugin đang bật" .plugin.enabled true

# --- 8. Uninstall: refused while on; the Keycloak client goes, the run log stays.
call "không gỡ khi đang bật" 409 "$SYS" DELETE "/admin/plugins/$PLUGIN"
call "tắt plugin" 200 "$SYS" POST "/admin/plugins/$PLUGIN/disable" '{}'
call "gỡ cài đặt" 200 "$SYS" DELETE "/admin/plugins/$PLUGIN"
field "đã gỡ" .removed true
check "client Keycloak đã xoá" 0 "$(kc_clients)"
check "lịch sử chạy được giữ" 1 "$(sql "SELECT (count(*) > 0)::int FROM api.plugin_run WHERE plugin_id='mst-check'")"
call "danh sách plugin sau khi gỡ" 200 "$SYS" GET /admin/plugins
field "plugin không còn trong danh sách" '[.[] | select(.id=="mst-check")] | length' 0
call "danh mục sau khi gỡ" 200 "$SYS" GET /admin/plugins/catalog
check "mst-check 1.0.0 lại chưa cài" chua-cai "$(state 1.0.0 http)"
