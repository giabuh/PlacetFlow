#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Installs a domain pack (gói ngành) on a clean deployment (DEMO_DATA=false), through the same routes an administrator
# uses: settings, units, people, budgets, then the pack's processes. Nothing here knows the domain; it reads the pack:
#   goi.json        {"orgName", "terms", "printNationalHeader", "vaiTro"}   (vaiTro: the pack's own groups, [{ma, ten}])
#   don-vi.csv      ma_dv,ten,truong            (truong: the username of the unit's head, may be empty)
#   nhan-vien.csv   ma,ho_ten,don_vi,chuc_vu,vai_tro   (vai_tro: roles separated by spaces)
#   dinh-muc.csv    don_vi,han_muc,nguong_truong_phong (for the current year)
#   processes/      <key>.bpmn20.xml and <key>.*.dmn (scripts/build-bundled.mts builds them from processes/specs/)
# Safe to run again: everything is created or updated. With --mat-khau-demo every person of the pack gets
# DEMO_USER_PASSWORD (demo stacks only); without it they get no password and the administrator gives one on the
# Users screen. Never prints a secret.
set -euo pipefail
# Also on Git Bash for Windows: jq.exe ends lines with CRLF, which breaks exact matches of what it prints.
jq() { command jq "$@" | tr -d '\r'; }
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

demo_password=0
if [ "${1:-}" = --mat-khau-demo ]; then demo_password=1; shift; fi
pack=${1:?"usage: scripts/cai-goi.sh [--mat-khau-demo] <pack directory, e.g. app/goi/doanh-nghiep>"}
for f in goi.json don-vi.csv nhan-vien.csv; do [ -f "$pack/$f" ] || { echo "Gói thiếu tệp $f: $pack" >&2; exit 1; }; done
# shortcut: department files (goi.json "nguon") are installed by the web install only; add them here if a pack needs them from the shell.
n_nguon=$(jq '(.nguon // []) | length' "$pack/goi.json")
[ "$n_nguon" = 0 ] || echo "Gói có $n_nguon nguồn dữ liệu phòng ban; lệnh này không nạp chúng. Hãy cài gói ở Quản trị › Cài đặt, hoặc tải từng tệp ở Liên thông dữ liệu." >&2

PUB=${PLACETFLOW_URL:-http://localhost:9080}
APP=$PUB/api
KC_ADMIN_URL=${KC_ADMIN_URL:-http://127.0.0.1:8081/auth}
ADMIN_USER=${ADMIN_USER:-quan.tri}

if [ "$(docker compose exec -T app printenv DEMO_DATA 2>/dev/null | tr -d '\r')" != false ]; then
  echo "Chỉ cài gói lên bản cài sạch: container app phải chạy với DEMO_DATA=false (xem scripts/reset-demo.sh --goi)." >&2
  exit 2
fi

token() {
  local pw=$DEMO_USER_PASSWORD
  [ "$1" != quan.tri ] || pw=${QUAN_TRI_PASSWORD:-$DEMO_USER_PASSWORD}
  curl -s "$PUB/auth/realms/placetflow/protocol/openid-connect/token" -d grant_type=password -d client_id=placetflow-web \
    -d "username=$1" --data-urlencode "password=$pw" | jq -r '.access_token // empty'
}
# The admin token is fetched for every call: the run is longer than a token lives.
api() { # method path [json] [curl options...]
  curl -s "${@:4}" -X "$1" -H "Authorization: Bearer $(token "$ADMIN_USER")" -H 'Content-Type: application/json' \
    ${3:+--data-binary @-} "$APP$2" <<<"${3:-}"
}
status() { api "$1" "$2" "${3-}" -o /dev/null -w '%{http_code}'; }
ok() { [ "$1" = 200 ] || [ "$1" = 201 ] || { echo "Lỗi $1 khi $2" >&2; exit 1; }; }
# CSV rows without the header, without CRs and blank lines.
rows() { tail -n +2 "$1" | tr -d '\r' | grep -v '^[[:space:]]*$' || true; }

for i in $(seq 60); do
  [ -n "$(token "$ADMIN_USER")" ] && [ "$(status GET /admin/processes)" = 200 ] && break
  [ "$i" = 60 ] && { echo "$ADMIN_USER chưa đăng nhập được hoặc ứng dụng chưa sẵn sàng" >&2; exit 1; }
  sleep 3
done

# 1. Name, words and national header printed on papers.
ok "$(status PUT /admin/config "$(jq -c '{orgName, terms: (.terms // {}), printNationalHeader: (.printNationalHeader != false)}' "$pack/goi.json")")" "lưu cài đặt"
echo "Cài đặt: $(jq -r .orgName "$pack/goi.json")"

# 1b. The pack's own groups (counters, rooms, a kiosk account), before the people who are given them. The role screen
# names the code from the name; a role that is already there is left as it is.
n_roles=$(jq '(.vaiTro // []) | length' "$pack/goi.json")
if [ "$n_roles" != 0 ]; then
  have=$(api GET /role-admin | jq -r '(.rows[]?.ma), (.unlabeled[]?)')
  while IFS=$'\t' read -r ma ten; do
    if grep -qxF "$ma" <<<"$have"; then continue; fi
    made=$(api POST /role-admin "$(jq -nc --arg t "$ten" '{ten:$t, phong_ban:""}')" | jq -r '.ma // empty')
    [ "$made" = "$ma" ] || { echo "Không tạo được vai trò $ma (hệ thống trả mã \"$made\")" >&2; exit 1; }
  done < <(jq -r '.vaiTro[] | [.ma, .ten] | @tsv' "$pack/goi.json")
  echo "Vai trò: $n_roles"
fi

# 2. Units, without heads yet: a head must exist as a person first.
while IFS=, read -r ma ten _; do
  c=$(status POST /units "$(jq -nc --arg m "$ma" --arg t "$ten" '{ma:$m, ten:$t, approvers:[]}')")
  [ "$c" = 409 ] && c=$(status PUT "/units/$ma" "$(jq -nc --arg t "$ten" '{ten:$t}')")
  ok "$c" "lưu đơn vị $ma"
done < <(rows "$pack/don-vi.csv")
echo "Đơn vị: $(rows "$pack/don-vi.csv" | wc -l | tr -d ' ')"

# 3. People: the last word of the name is the given name, the rest the family name (Nguyễn Văn | An).
uid_of() { api GET "/users?q=$1" | jq -r --arg u "$1" '[.rows[] | select(.username == $u)][0].id // empty'; }
while IFS=, read -r ma ho_ten don_vi chuc_vu vai_tro; do
  body=$(jq -nc --arg u "$ma" --arg f "${ho_ten##* }" --arg l "${ho_ten% *}" --arg d "$don_vi" --arg t "$chuc_vu" --arg r "$vai_tro" \
    '{username:$u, firstName:$f, lastName:$l, email:($u + "@example.com"), roles:($r | split(" ") | map(select(. != ""))), unit:$d, title:$t}')
  c=$(status POST /users "$body")
  if [ "$c" = 409 ]; then # already here: keeps the address the person has
    mail=$(api GET "/users?q=$ma" | jq -r --arg u "$ma" '[.rows[] | select(.username == $u)][0].email // empty')
    c=$(status PUT "/users/$(uid_of "$ma")" "$(jq -c --arg m "$mail" 'del(.username) | if $m != "" then .email = $m else . end' <<<"$body")")
  fi
  ok "$c" "lưu người dùng $ma"
done < <(rows "$pack/nhan-vien.csv")
echo "Người dùng: $(rows "$pack/nhan-vien.csv" | wc -l | tr -d ' ')"

if [ "$demo_password" = 1 ]; then
  kc_token() {
    curl -s "$KC_ADMIN_URL/realms/master/protocol/openid-connect/token" -d grant_type=password -d client_id=admin-cli \
      -d username=admin --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" | jq -r '.access_token // empty'
  }
  while IFS=, read -r ma _; do
    id=$(curl -s -H "Authorization: Bearer $(kc_token)" "$KC_ADMIN_URL/admin/realms/placetflow/users?username=$ma&exact=true" | jq -r '.[0].id // empty')
    c=$(jq -nc --arg p "$DEMO_USER_PASSWORD" '{type:"password", value:$p, temporary:false}' | curl -s -o /dev/null -w '%{http_code}' \
      -X PUT -H "Authorization: Bearer $(kc_token)" -H 'Content-Type: application/json' --data-binary @- "$KC_ADMIN_URL/admin/realms/placetflow/users/$id/reset-password")
    [ "$c" = 204 ] || { echo "Lỗi $c khi đặt mật khẩu demo cho $ma" >&2; exit 1; }
  done < <(rows "$pack/nhan-vien.csv")
  echo "Mật khẩu demo: đã đặt (DEMO_USER_PASSWORD trong .env)"
fi

# 4. Heads: the app makes the unit's head role and gives it to the person.
while IFS=, read -r ma ten truong; do
  [ -n "$truong" ] || continue
  id=$(uid_of "$truong")
  [ -n "$id" ] || { echo "Trưởng đơn vị $ma ($truong) không có trong nhan-vien.csv" >&2; exit 1; }
  ok "$(status PUT "/units/$ma" "$(jq -nc --arg t "$ten" --arg a "$id" '{ten:$t, approvers:[$a]}')")" "gán trưởng đơn vị $ma"
done < <(rows "$pack/don-vi.csv")

# 5. Budgets for this year, through the Finance import gate.
if [ -f "$pack/dinh-muc.csv" ]; then
  year=$(TZ=Asia/Ho_Chi_Minh date +%Y)
  budgets=$(mktemp)
  { echo "don_vi,nam,han_muc,nguong_truong_phong"; rows "$pack/dinh-muc.csv" | while IFS=, read -r d h n; do echo "$d,$year,$h,$n"; done; } >"$budgets"
  ./scripts/import-csv.sh tc_dinh_muc "$budgets"
  rm -f "$budgets"
fi

# 6. Processes, deployed as the administrator would upload them.
shopt -s nullglob
for bpmn in "$pack"/processes/*.bpmn20.xml; do
  key=$(basename "$bpmn" .bpmn20.xml)
  deployed=$(ADMIN_USER=$ADMIN_USER ./scripts/deploy-process.sh "$bpmn" "$pack"/processes/"$key".*.dmn | jq -r '.key // empty')
  [ "$deployed" = "$key" ] || { echo "Không triển khai được quy trình $key" >&2; exit 1; }
  echo "Quy trình: $key"
done
echo "Đã cài gói $(jq -r '.ten // empty' "$pack/goi.json") từ $pack"
