#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# End-to-end check of the company pack (scripts/reset-demo.sh --goi doanh-nghiep): the pack's settings, people and
# budgets are in place, nothing of the school is, and its three processes run through to a paper that verifies in public.
# Safe to run again; each run spends a little of this year's budgets.
set -euo pipefail
# Also on Git Bash for Windows: jq.exe ends lines with CRLF, which breaks exact matches of what it prints.
jq() { command jq "$@" | tr -d '\r'; }
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
export COMPOSE_PATH_SEPARATOR=:

PUB=${PLACETFLOW_URL:-http://localhost:9080}
APP=$PUB/api
PACK=app/goi/doanh-nghiep
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (expected $2, got $3)"; fail=1; fi; }
present() { if [ -n "$2" ] && [ "$2" != null ]; then check "$1" true true; else check "$1" true false; fi; }
token() {
  local pw=$DEMO_USER_PASSWORD
  [ "$1" != quan.tri ] || pw=${QUAN_TRI_PASSWORD:-$DEMO_USER_PASSWORD}
  curl -s "$PUB/auth/realms/placetflow/protocol/openid-connect/token" -d grant_type=password -d client_id=placetflow-web \
    -d "username=$1" --data-urlencode "password=$pw" | jq -r '.access_token // empty'
}
declare -A tokens
for u in quan.tri gd.an tp.kinhdoanh nv.kinhdoanh ketoan.truong nv.ketoan tp.kho nv.kho; do tokens[$u]=$(token "$u"); present "$u signs in" "${tokens[$u]}"; done
call() { curl -s -X "$2" -H "Authorization: Bearer ${tokens[$1]}" -H 'Content-Type: application/json' ${4:+--data-binary @-} "$APP$3" <<<"${4:-}"; }
status() { curl -s -o /dev/null -w '%{http_code}' -X "$2" -H "Authorization: Bearer ${tokens[$1]}" -H 'Content-Type: application/json' ${4:+--data-binary @-} "$APP$3" <<<"${4:-}"; }
sql() { docker compose exec -T postgres psql -U postgres -Atc "$1" | tr -d '\r'; }
poll() { local out i; for ((i = 0; i < 40; i++)); do out=$("$@") || true; if [ -n "$out" ] && [ "$out" != null ]; then echo "$out"; return; fi; sleep 3; done; }
task_titled() { call "$1" GET /tasks | jq -r --arg t "$2" '[.[] | select(.title==$t)][0].id // empty'; }
wait_task() { poll task_titled "$@"; }
doc_beyond() { local docs; docs=$(call "$1" GET /documents); [ "$(jq length <<<"$docs")" -gt "$2" ] && jq -r '.[0].id' <<<"$docs"; }
wait_doc() { poll doc_beyond "$@"; }
def_of() { call "$1" GET /processes | jq -r --arg k "$2" '.[] | select(.key==$k) | .id'; }
remaining() { sql "SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi='$1'"; }

# --- The pack's settings and people, with Vietnamese intact.
check "the organization has a name" true "$(call nv.kinhdoanh GET /config | jq -r '.orgName | length > 0')"
check "the pack's word for papers" "chứng từ" "$(call nv.kinhdoanh GET /config | jq -r .terms.vanBan)"
check "unit names are stored intact" "Phòng Kinh doanh" "$(sql "SELECT ten FROM nhan_su.don_vi WHERE ma_dv='kinh-doanh'")"
check "people are on the staff list" "$(($(grep -c . $PACK/nhan-vien.csv) - 1))" "$(sql 'SELECT count(*) FROM nhan_su.can_bo')"
check "names read family name first" "Hoàng Thị Hoa" "$(call quan.tri GET '/users?q=nv.ketoan' | jq -r '.rows[0] | .lastName + " " + .firstName')"
check "a unit without a head falls back to Ban Giám đốc" ban-giam-doc "$(sql "SELECT nhom_truong_don_vi FROM api.can_bo WHERE ma_cb='gd.an'")"
check "budgets are loaded for this year" 5 "$(sql 'SELECT count(*) FROM api.dinh_muc_con_lai')"

# --- Nothing of the school.
check "the catalog holds the pack's processes" mua-sam,nghi-phep,tam-ung "$(call nv.kinhdoanh GET /processes | jq -r '[.[].key] | sort | join(",")')"
check "the student account does not exist" "" "$(token 2280600001)"
check "no students" 0 "$(sql 'SELECT count(*) FROM dao_tao.sinh_vien')"
check "only the three neutral sources" can_bo,dinh_muc_con_lai,ekg_ngan_sach "$(sql "SELECT string_agg(view, ',' ORDER BY view) FROM api.nguon_du_lieu")"

run=$(date +%s)
# --- Purchase within the threshold: the unit's head decides, a paper verifies in public, the budget goes down.
buy=$(def_of nv.kinhdoanh mua-sam)
present "a salesperson sees the purchase request" "$buy"
title="Mua máy in ($run)"
docs=$(call nv.kinhdoanh GET /documents | jq length)
before=$(remaining kinh-doanh)
pi=$(call nv.kinhdoanh POST /requests "$(jq -nc --arg p "$buy" --arg t "$title" '{processId:$p, values:{title:$t, hangMuc:"thiet-bi", soTien:5000000}}')" | jq -r .process_instance_id)
present "the purchase request starts" "$pi"
task=$(wait_task tp.kinhdoanh "$title")
present "the head of Sales gets it" "$task"
check "the head of Accounting does not see it" "" "$(task_titled ketoan.truong "$title")"
check "the requester cannot decide it" 403 "$(status nv.kinhdoanh POST "/tasks/$task" '{"values":{"decision":"duyet"}}')"
check "the head of Sales approves" 200 "$(status tp.kinhdoanh POST "/tasks/$task" '{"values":{"decision":"duyet"}}')"
doc=$(wait_doc nv.kinhdoanh "$docs")
present "the requester gets the approval slip" "$doc"
check "the slip verifies in public" hop-le "$(curl -s "$PUB/public/verify/$doc" | jq -r .status)"
check "the slip takes the amount off the budget" "$((before - 5000000))" "$(remaining kinh-doanh)"

# --- Purchase over the threshold: Ban Giám đốc decides, and the head of the unit is skipped.
title="Mua xe tải ($run)"
call nv.kinhdoanh POST /requests "$(jq -nc --arg p "$buy" --arg t "$title" '{processId:$p, values:{title:$t, hangMuc:"thiet-bi", soTien:50000000}}')" >/dev/null
task=$(wait_task gd.an "$title")
present "over the threshold goes to the director" "$task"
check "the head of Sales does not get it" "" "$(task_titled tp.kinhdoanh "$title")"
check "the director rejects it" 200 "$(status gd.an POST "/tasks/$task" '{"values":{"decision":"tu-choi","comment":"Chưa cần"}}')"

# --- Cash advance, from another unit.
title="Tạm ứng công tác ($run)"
docs=$(call nv.kho GET /documents | jq length)
call nv.kho POST /requests "$(jq -nc --arg p "$(def_of nv.kho tam-ung)" --arg t "$title" '{processId:$p, values:{title:$t, hangMuc:"cong-tac", soTien:3000000}}')" >/dev/null
task=$(wait_task tp.kho "$title")
present "the head of the warehouse gets the advance" "$task"
check "the head of the warehouse approves" 200 "$(status tp.kho POST "/tasks/$task" '{"values":{"decision":"duyet"}}')"
doc=$(wait_doc nv.kho "$docs")
check "the advance's slip verifies in public" hop-le "$(curl -s "$PUB/public/verify/$doc" | jq -r .status)"

# --- Leave request: no money, a confirmation paper.
title="Nghỉ phép năm ($run)"
docs=$(call nv.ketoan GET /documents | jq length)
pi=$(call nv.ketoan POST /requests "$(jq -nc --arg p "$(def_of nv.ketoan nghi-phep)" --arg t "$title" '{processId:$p, values:{title:$t, loaiNghi:"phep-nam", soNgay:2}}')" | jq -r .process_instance_id)
task=$(wait_task ketoan.truong "$title")
present "the chief accountant gets the leave request" "$task"
check "the chief accountant approves" 200 "$(status ketoan.truong POST "/tasks/$task" '{"values":{"decision":"duyet"}}')"
doc=$(wait_doc nv.ketoan "$docs")
check "the leave paper verifies in public" hop-le "$(curl -s "$PUB/public/verify/$doc" | jq -r .status)"
check "the approver is recorded family name first" true "$(call nv.ketoan GET "/requests/$pi/timeline" | jq 'any(.events[]?; .text | contains("Phạm Thị Dung"))')"

[ "$fail" = 0 ] && echo "All pack checks passed" || { echo "Some pack checks failed"; exit 1; }
