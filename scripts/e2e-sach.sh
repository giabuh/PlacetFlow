#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# End-to-end check of a clean deployment (DEMO_DATA=false) with an organization that is not a school: nothing of the
# demo is present, the example in app/examples/de-nghi-chung/ is imported and deployed the way a real organization
# would, people are added through Keycloak's admin REST API (the same thing the admin console does), and a request
# runs through to a paper with the organization's name that verifies in public.
# Safe to run again on the same stack: imports are upserts and the Keycloak users and roles may already exist.
# Run it with the same environment as `docker compose` (COMPOSE_PROJECT_NAME, DEMO_DATA=false, KEYCLOAK_REALM_FILE, ORG_NAME).
set -euo pipefail
# Also on Git Bash for Windows: jq.exe ends lines with CRLF, which breaks exact matches of what it prints.
jq() { command jq "$@" | tr -d '\r'; }
# /proc/sys/kernel/random/uuid exists on Linux only.
uuid() { local h; h=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n'); echo "${h:0:8}-${h:8:4}-4${h:13:3}-a${h:17:3}-${h:20:12}"; }
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

PUB=${PLACETFLOW_URL:-http://localhost:9080}
APP=$PUB/api
KC=$PUB/auth
KC_ADMIN_URL=${KC_ADMIN_URL:-http://127.0.0.1:8081/auth}
EX=app/examples/de-nghi-chung

if [ "$(docker compose exec -T app printenv DEMO_DATA 2>/dev/null | tr -d '\r')" != false ]; then
  echo "Refusing to run: the running app container does not have DEMO_DATA=false (start it with DEMO_DATA=false," >&2
  echo "KEYCLOAK_REALM_FILE=./platform/keycloak/realm-sach.json and ORG_NAME, on empty volumes; see docs/guides/DEPLOY_FOR_ORGANIZATION.md)." >&2
  exit 2
fi
ORG=$(docker compose exec -T app printenv ORG_NAME | tr -d '\r')
[ -n "$ORG" ] || { echo "The app container has no ORG_NAME" >&2; exit 2; }

fail=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (expected $2, got $3)"; fail=1; fi; }
token() {
  local pw=$DEMO_USER_PASSWORD
  [ "$1" != quan.tri ] || pw=${QUAN_TRI_PASSWORD:-$DEMO_USER_PASSWORD}
  curl -s $KC/realms/placetflow/protocol/openid-connect/token -d grant_type=password \
    -d client_id=placetflow-web -d "username=$1" --data-urlencode "password=$pw" | jq -r '.access_token // empty'
}
api() { # user method path [body] [curl options...]
  curl -s "${@:5}" -X "$2" -H "Authorization: Bearer ${tokens[$1]}" -H 'Content-Type: application/json' ${4:+--data-binary @-} "$APP$3" <<<"${4:-}"
}
call() { api "$1" "$2" "$3" "${4-}"; }
status() { api "$1" "$2" "$3" "${4-}" -o /dev/null -w '%{http_code}'; }
present() { # name value: passes when the value is non-empty and not null
  if [ -n "$2" ] && [ "$2" != null ]; then check "$1" true true; else check "$1" true false; fi
}
poll() { # command...: prints the first non-empty, non-null output, retrying POLL_TRIES (default 40) times, 3 s apart
  local out i
  for ((i = 0; i < ${POLL_TRIES:-40}; i++)); do
    out=$("$@") || true
    if [ -n "$out" ] && [ "$out" != null ]; then echo "$out"; return; fi
    sleep 3
  done
}
newest_doc() { # user count_before: the id of the user's newest document once they have more than count_before
  POLL_TRIES=20 poll doc_beyond "$@"
}
doc_beyond() { # user count_before
  local docs; docs=$(call "$1" GET /documents)
  [ "$(jq length <<<"$docs")" -gt "$2" ] && jq -r '.[0].id' <<<"$docs"
}
sql() { docker compose exec -T postgres psql -U postgres -Atc "$1"; }
declare -A tokens

# The app answers before its worker is up; wait until the admin can sign in and list processes.
admin_ready() {
  tokens[admin]=$(token quan.tri)
  [ -n "${tokens[admin]}" ] && [ "$(status admin GET /admin/processes)" = 200 ] && echo ready
}
POLL_TRIES=60 poll admin_ready >/dev/null
tokens[admin]=$(token quan.tri)
present "quan.tri signs in with QUAN_TRI_PASSWORD" "${tokens[admin]}"
# The stored name and words persist in the volume and this script promises to be safe to rerun: start from the defaults.
restore() { status admin PUT /admin/config '{"orgName":null,"terms":{},"printNationalHeader":true}'; }
check "settings: back to the defaults" 200 "$(restore)"
check "settings: the name is ORG_NAME again" "$ORG" "$(call admin GET /config | jq -r .orgName)"
# The e2e-* roles this script makes are removed at the start (reruns) and at the end, in Keycloak and in the registry.
KC_ADMIN=$(curl -s "$KC_ADMIN_URL/realms/master/protocol/openid-connect/token" -d grant_type=password -d client_id=admin-cli \
  -d username=admin --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" | jq -r '.access_token // empty')
master_token() { # a fresh master admin-cli token: they live about a minute, so nothing long-running reuses one
  curl -s "$KC_ADMIN_URL/realms/master/protocol/openid-connect/token" -d grant_type=password -d client_id=admin-cli \
    -d username=admin --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" | jq -r '.access_token // empty'
}
drop_roles() {
  local r
  for r in $(sql "SELECT ma FROM api.vai_tro WHERE ma LIKE 'e2e-%'") e2e-ke-toan e2e-gop; do
    curl -s -o /dev/null -X DELETE -H "Authorization: Bearer $(master_token)" "$KC_ADMIN_URL/admin/realms/placetflow/roles/$r"
  done
  sql "DELETE FROM api.vai_tro WHERE ma LIKE 'e2e-%'" >/dev/null
}
drop_roles
check "registry: 4 roles on a clean deployment, plus the unit's head role" true \
  "$(sql "SELECT string_agg(ma, ',' ORDER BY ma) FROM api.vai_tro" | grep -qE '^ban-giam-doc,nhan-vien,quan-tri-he-thong,quan-tri-quy-trinh(,(tp|truong)-hanh-chinh)?$' && echo true || echo false)"
check "registry: 3 sources on a clean deployment" can_bo,dinh_muc_con_lai,ekg_ngan_sach "$(sql "SELECT string_agg(view, ',' ORDER BY view) FROM api.nguon_du_lieu")"

# --- 1. Nothing of the demo.
first=$([ "$(sql 'SELECT (SELECT count(*) FROM nhan_su.don_vi) + (SELECT count(*) FROM nhan_su.can_bo)')" = 0 ] && echo 1 || echo 0)
check "demo: no students" 0 "$(sql 'SELECT count(*) FROM dao_tao.sinh_vien')"
check "demo: no student records" 0 "$(sql 'SELECT count(*) FROM ctsv.ho_so')"
check "demo: no budgets" 0 "$(sql 'SELECT count(*) FROM tai_chinh.dinh_muc')"
check "demo: no course catalog" 0 "$(sql 'SELECT count(*) FROM dao_tao.hoc_phan')"
if [ "$first" = 1 ]; then
  echo "     first run on this stack: staff tables and the process list must be empty"
  check "demo: no units before the import" 0 "$(sql 'SELECT count(*) FROM nhan_su.don_vi')"
  check "demo: no staff before the import" 0 "$(sql 'SELECT count(*) FROM nhan_su.can_bo')"
  check "demo: the admin's process list is empty before deploying" 0 "$(call admin GET /admin/processes | jq length)"
fi
check "demo: the student 2280600001 cannot log in" "" "$(token 2280600001)"
check "demo: no xac-nhan-sinh-vien in the admin list" 0 "$(call admin GET /admin/processes | jq '[.[] | select(.key=="xac-nhan-sinh-vien")] | length')"
check "demo: no xac-nhan-sinh-vien for the admin as a requester" 0 "$(call admin GET /processes | jq '[.[] | select(.key=="xac-nhan-sinh-vien")] | length')"

# --- 2. The organization, built through the app as quan.tri: units, then the people of can-bo.csv, then the head.
save_unit() { # code name: POST, or PUT when the unit already exists (rerun)
  local c; c=$(status admin POST /units "$(jq -nc --arg m "$1" --arg t "$2" '{ma:$m, ten:$t, approvers:[]}')")
  [ "$c" = 409 ] && c=$(status admin PUT "/units/$1" "$(jq -nc --arg t "$2" '{ten:$t}')")
  check "units: $1 is saved through the app" true "$([ "$c" = 200 ] || [ "$c" = 201 ] && echo true || echo false)"
}
save_unit hanh-chinh "Phòng Hành chính"
save_unit kinh-doanh "Phòng Kinh doanh"
check "units: a bad code is refused" 400 "$(status admin POST /units '{"ma":"Bad Code","ten":"X","approvers":[]}')"
check "units: a taken code is a conflict" 409 "$(status admin POST /units '{"ma":"hanh-chinh","ten":"X","approvers":[]}')"
check "units: two exist" 2 "$(sql 'SELECT count(*) FROM nhan_su.don_vi')"
while IFS=, read -r ma ho_ten don_vi _ chuc_vu; do
  body=$(jq -nc --arg u "$ma" --arg f "${ho_ten##* }" --arg l "${ho_ten% *}" --arg d "$don_vi" --arg t "$chuc_vu" \
    '{username:$u, firstName:$f, lastName:$l, email:($u+"@example.com"), roles:["nhan-vien"], unit:$d, title:$t}')
  c=$(status admin POST /users "$body")
  if [ "$c" = 409 ]; then
    uid=$(call admin GET "/users?q=$ma" | jq -r --arg u "$ma" '[.rows[]|select(.username==$u)][0].id')
    c=$(status admin PUT "/users/$uid" "$(jq -c 'del(.username)' <<<"$body")")
  fi
  check "staff: $ma is saved through the app" true "$([ "$c" = 200 ] || [ "$c" = 201 ] && echo true || echo false)"
done < <(tail -n +2 $EX/can-bo.csv)
uid_of() { call admin GET "/users?q=$1" | jq -r --arg u "$1" '[.rows[]|select(.username==$u)][0].id'; }
check "import: staff made by the app" "$(($(grep -c . $EX/can-bo.csv) - 1))" "$(sql 'SELECT count(*) FROM nhan_su.can_bo')"
./scripts/import-csv.sh ns_can_bo $EX/can-bo.csv >/dev/null
check "import: a CSV import after the app does not duplicate" "$(($(grep -c . $EX/can-bo.csv) - 1))" "$(sql 'SELECT count(*) FROM nhan_su.can_bo')"
hung_id=$(uid_of tp.hung); hoa_id=$(uid_of nv.hoa)
present "staff: tp.hung has an id" "$hung_id"
check "units: tp.hung becomes the approver of hanh-chinh" 200 "$(status admin PUT /units/hanh-chinh "$(jq -nc --arg a "$hung_id" '{ten:"Phòng Hành chính", approvers:[$a]}')")"
check "import: a unit with no head falls back to ban-giam-doc" ban-giam-doc "$(sql "SELECT nhom_truong_don_vi FROM api.can_bo WHERE ma_cb='nv.lan'")"

# --- 3. quan.tri deploys the example.
deployed=$(ADMIN_USER=quan.tri ./scripts/deploy-process.sh $EX/de-nghi-chung.bpmn20.xml $EX/de-nghi-chung.*.dmn | jq -r .key)
check "quan.tri deploys the example" de-nghi-chung "$deployed"
check "the admin lists the example" 1 "$(call admin GET /admin/processes | jq '[.[] | select(.key=="de-nghi-chung")] | length')"

# --- 4. People, through Keycloak's admin REST API (what the admin console does).
kc_admin=$KC_ADMIN
present "Keycloak admin signs in" "$kc_admin"
kc() { curl -s -H "Authorization: Bearer $(master_token)" -H 'Content-Type: application/json' "$@"; }
KR=$KC_ADMIN_URL/admin/realms/placetflow
while IFS=, read -r ma _; do
  id=$(kc "$KR/users?username=$ma&exact=true" | jq -r '.[0].id // empty')
  kc -o /dev/null -X PUT "$KR/users/$id/reset-password" -d "$(jq -nc --arg p "$DEMO_USER_PASSWORD" '{type:"password", value:$p, temporary:false}')"
  tokens[$ma]=$(token "$ma")
  present "Keycloak user $ma signs in" "${tokens[$ma]}"
done < <(tail -n +2 $EX/can-bo.csv)

# The unit's role comes from the app (truong-hanh-chinh), or is the CSV's on a stack that ran an older version.
unit_role=$(call admin GET /units | jq -r '.rows[]|select(.ma=="hanh-chinh")|.role')
check "the unit's head role is a registered role" true "$([[ $unit_role =~ ^(tp|truong)-hanh-chinh$ ]] && echo true || echo false)"
label=$(call tp.hung GET /roles | jq -r --arg r "$unit_role" '.[] | select(.ma==$r) | .ten')
check "role labels: the head's role is labeled for the unit" true "$([ "$label" = "Trưởng Phòng Hành chính" ] || [ "$label" = "Trưởng phòng Hành chính" ] && echo true || echo false)"
check "units: nv.minh may not list them" 403 "$(status nv.minh GET /units)"

# --- 5. A request, its approval, the issued paper.
run=$(date +%s)
def=$(call nv.minh GET /processes | jq -r '.[] | select(.key=="de-nghi-chung") | .id')
present "staff member sees de-nghi-chung" "$def"
check "the head of another unit does not decide for this unit" 0 "$(call nv.lan GET /tasks | jq length)"
# A request's screening variable as Flowable keeps it: the requester's own list does not carry the AI label.
screening() { docker compose exec -T postgres psql -U postgres -d flowable -Atc "SELECT text_ FROM act_hi_varinst WHERE proc_inst_id_='$1' AND name_='$2'" | tr -d '\r'; } # instance variable
verdict_of() { screening "$2" aiVerdict; } # user process-instance (the user is kept for the callers)
task_titled() { call "$1" GET /tasks | jq -r --arg t "$2" '[.[] | select(.title==$t)][0].id // empty'; }
wait_verdict() { poll verdict_of "$@"; } # user process-instance
wait_task() { poll task_titled "$@"; } # user title -> task id
title="Đề nghị cấp bàn làm việc ($run)"
check "a request without a note is refused" 400 "$(status nv.minh POST /requests "$(jq -nc --arg p "$def" '{processId:$p, values:{title:"x"}}')")"
docs_before=$(call nv.minh GET /documents | jq length)
pi=$(call nv.minh POST /requests "$(jq -nc --arg p "$def" --arg t "$title" '{processId:$p, values:{title:$t, note:"Cần thêm một bàn làm việc cho nhân viên mới."}}')" | jq -r .process_instance_id)
present "the request is started" "$pi"
check "screening by the rule: hop-le" hop-le "$(wait_verdict nv.minh "$pi")"
task=$(wait_task tp.hung "$title")
present "the head of the unit gets the task" "$task"
check "the requester cannot decide it" 403 "$(status nv.minh POST "/tasks/$task" '{"values":{"decision":"duyet"}}')"
check "staff of another unit cannot open it" 403 "$(status nv.lan GET "/tasks/$task")"
check "the head approves" 200 "$(status tp.hung POST "/tasks/$task" '{"values":{"decision":"duyet"}}')"
doc_id=$(newest_doc nv.minh "$docs_before")
present "the staff member gets the issued paper" "$doc_id"

# The head changes while a request waits: the new holder gets it, the old one does not, and emptying is refused.
set_approvers() { status admin PUT /units/hanh-chinh "$(jq -nc --arg a "$1" '{ten:"Phòng Hành chính", approvers:[$a]}')"; }
title8="Đề nghị khi đổi người duyệt ($run)"
pi8=$(call nv.minh POST /requests "$(jq -nc --arg p "$def" --arg t "$title8" '{processId:$p, values:{title:$t, note:"Kiểm tra đổi người duyệt."}}')" | jq -r .process_instance_id)
task8=$(wait_task tp.hung "$title8")
present "head change: the old head sees the request" "$task8"
check "head change: nv.hoa becomes the approver" 200 "$(set_approvers "$hoa_id")"
tokens[nv.hoa]=$(token nv.hoa); tokens[tp.hung]=$(token tp.hung)
check "head change: the new head sees the task" "$task8" "$(task_titled nv.hoa "$title8")"
check "head change: the old head is refused" 403 "$(status tp.hung GET "/tasks/$task8")"
check "head change: tp.hung may not decide it" 403 "$(status tp.hung POST "/tasks/$task8" '{"values":{"decision":"duyet"}}')"
check "head change: emptying with a request waiting is a conflict" 409 "$(status admin PUT /units/hanh-chinh '{"ten":"Phòng Hành chính","approvers":[]}')"
docs8=$(call nv.minh GET /documents | jq length)
check "head change: the new head approves" 200 "$(status nv.hoa POST "/tasks/$task8" '{"values":{"decision":"duyet"}}')"
present "head change: the paper is issued" "$(newest_doc nv.minh "$docs8")"
check "head change: tp.hung is the approver again" 200 "$(set_approvers "$hung_id")"
tokens[tp.hung]=$(token tp.hung); tokens[nv.hoa]=$(token nv.hoa)
check "head change: the unit's role is unchanged" "$unit_role" "$(call admin GET /units | jq -r '.rows[]|select(.ma=="hanh-chinh")|.role')"

# A unit without a head goes to ban-giam-doc, which quan.tri holds; a rejection ends the request without a paper.
title2="Đề nghị mua văn phòng phẩm ($run)"
pi2=$(call nv.lan POST /requests "$(jq -nc --arg p "$def" --arg t "$title2" '{processId:$p, values:{title:$t, note:"Giấy in và bút."}}')" | jq -r .process_instance_id)
task2=$(wait_task admin "$title2")
present "a unit without a head: ban-giam-doc gets the task" "$task2"
check "ban-giam-doc rejects it" 200 "$(status admin POST "/tasks/$task2" '{"values":{"decision":"tu-choi","comment":"Chưa cần"}}')"

# Nobody decides on their own request, so a second Ban Giám đốc member (no unit, no staff row) decides what quan.tri sends.
c=$(status admin POST /users '{"username":"bgd.an","firstName":"An","lastName":"Ban Giám đốc","email":"bgd.an@example.org","roles":["ban-giam-doc"]}')
check "users: a second ban-giam-doc member is saved" true "$([ "$c" = 201 ] || [ "$c" = 200 ] || [ "$c" = 409 ] && echo true || echo false)"
kc -o /dev/null -X PUT "$KR/users/$(uid_of bgd.an)/reset-password" -d "$(jq -nc --arg p "$DEMO_USER_PASSWORD" '{type:"password", value:$p, temporary:false}')"
tokens[bgd.an]=$(token bgd.an)
present "Keycloak user bgd.an signs in" "${tokens[bgd.an]}"
# A sender missing from the staff list (quan.tri has no row in can_bo): Ban Giám đốc decides, with the reason shown.
title3="Đề nghị của người ngoài danh sách ($run)"
docs_admin=$(call admin GET /documents | jq length)
pi3=$(call admin POST /requests "$(jq -nc --arg p "$def" --arg t "$title3" '{processId:$p, values:{title:$t, note:"Gửi từ tài khoản quản trị."}}')" | jq -r .process_instance_id)
check "sender not in the staff list: khong-du-dieu-kien" khong-du-dieu-kien "$(wait_verdict admin "$pi3")"
task3=$(wait_task admin "$title3")
present "sender not in the staff list: the task is in ban-giam-doc's inbox" "$task3"
check "sender not in the staff list: the reason is shown" 1 "$(screening "$pi3" aiReview | grep -cF 'Người gửi chưa có trong danh sách nhân sự')"
# The note is enforced when the paper is issued: without it the approval is accepted, nothing is issued, and the task
# comes back to the approvers.
check "the sender may not decide on their own request" 403 "$(status admin POST "/tasks/$task3" '{"values":{"decision":"duyet"}}')"
check "approving without an exception note issues nothing" 200 "$(status bgd.an POST "/tasks/$task3" '{"values":{"decision":"duyet"}}')"
returned_task() { local id; id=$(task_titled admin "$title3"); [ "$id" != "$task3" ] && echo "$id"; }
task3b=$(POLL_TRIES=20 poll returned_task)
present "without the note the task returns to ban-giam-doc" "$task3b"
check "without the note no paper is issued" "$docs_admin" "$(call admin GET /documents | jq length)"
check "approving with an exception note" 200 "$(status bgd.an POST "/tasks/$task3b" '{"values":{"decision":"duyet","exceptionNote":"Quản trị viên gửi thay, đã kiểm tra"}}')"
doc3=$(newest_doc admin "$docs_admin")
present "the exception approval issues a paper" "$doc3"
v3=$(curl -s "$PUB/public/verify/$doc3")
check "verify (not in the staff list): hop-le" hop-le "$(jq -r .status <<<"$v3")"
check "verify (not in the staff list): no holder fields" false "$(jq 'has("holder_name") or has("name_short") or has("student_tail")' <<<"$v3")"
anchor_of() { sql "SELECT coalesce((SELECT seq || '.' || left(hash, 32) FROM api.document_events WHERE seq < (SELECT seq FROM api.document_events WHERE document_id='$1' AND kind='cap') ORDER BY seq DESC LIMIT 1), '0.' || repeat('0', 32))"; }
anchor3=$(anchor_of "$doc3")
check "verify (not in the staff list): the paper's anchor matches" true "$(curl -s "$PUB/public/verify/$doc3?moc=$anchor3" | jq -r .moc_khop)"
echo "     paper (staff): $doc_id    paper (not in the staff list): $doc3 moc=$anchor3"

# --- 6. The paper.
pdf=$(mktemp)
check "the holder downloads the PDF" 200 "$(curl -s -o "$pdf" -w '%{http_code}' -H "Authorization: Bearer ${tokens[nv.minh]}" "$APP/documents/$doc_id/pdf")"
text=$(pdftotext -enc UTF-8 -layout "$pdf" - 2>/dev/null | tr '\n' ' ' | tr -s ' ')
rm -f "$pdf"
check "the paper names the organization" true "$(grep -qF "$ORG" <<<"$text" && echo true || echo false)"
check "the paper carries the ledger anchor (Dấu kiểm tra)" true "$(grep -qF 'Dấu kiểm tra' <<<"$text" && echo true || echo false)"

# --- 7. Public verification.
v=$(curl -s "$PUB/public/verify/$doc_id")
check "verify: hop-le" hop-le "$(jq -r .status <<<"$v")"
check "verify: org_name is ORG_NAME" "$ORG" "$(jq -r .org_name <<<"$v")"
check "verify: the holder is shown by full name" "Lê Văn Minh" "$(jq -r .holder_name <<<"$v")"
check "verify: no student or school fields" false "$(jq 'has("name_short") or has("student_tail") or has("school_name")' <<<"$v")"
check "verify: template" phieu-xac-nhan-chung "$(jq -r .template <<<"$v")"
paper=$(anchor_of "$doc_id")
echo "     paper (staff): $doc_id moc=$paper"
check "verify: the paper's anchor matches" true "$(curl -s "$PUB/public/verify/$doc_id?moc=$paper" | jq -r .moc_khop)"
if [ "${paper: -1}" = 0 ]; then bad="${paper%?}1"; else bad="${paper%?}0"; fi
check "verify: a changed anchor is not verifiable" khong-xac-minh "$(curl -s "$PUB/public/verify/$doc_id?moc=$bad" | jq -r .status)"

# --- 7b. Processes made with the canvas routes: no XML from the browser, run on Flowable to a paper.
GW=$PUB
svc=$(curl -s $KC/realms/placetflow/protocol/openid-connect/token -d grant_type=client_credentials -d client_id=placetflow-bff \
  --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token)
SPECS=app/examples/specs
graph_of() { call admin POST /admin/canvas/from-spec "$(jq -c '{spec: .}' "$1")" | jq -c .graph; }
design() { # spec-file: deploys over the version now live, so the script stays safe to rerun
  local base; base=$(call admin GET "/admin/canvas/process/$(jq -r .key "$1")" | jq '.version // null')
  call admin POST /admin/canvas/deploy "$(jq -c --argjson g "$(graph_of "$1")" --argjson b "$base" -n '{graph: $g, baseVersion: $b}')"
}
def_of() { call "$1" GET /processes | jq -r --arg k "$2" '.[] | select(.key==$k) | .id'; }
docs_of() { call "$1" GET /documents | jq length; }

check "canvas: the catalog offers the staff source with its approver column" nhom_truong_don_vi "$(call admin GET /admin/builder/catalog | jq -r '.sources[] | select(.view=="can_bo") | .cot_nhom_duyet[0]')"
check "canvas: the minimal spec checks with no error" 0 "$(call admin POST /admin/canvas/check "$(jq -c --argjson g "$(graph_of $SPECS/minimal.json)" -n '{graph: $g, baseVersion: null}')" | jq '[.findings[] | select(.severity=="error")] | length')"
check "canvas: the minimal spec deploys" de-nghi-toi-gian "$(design $SPECS/minimal.json | jq -r .key)"
check "canvas: a stale base version answers 409" 409 "$(status admin POST /admin/canvas/deploy "$(jq -c --argjson g "$(graph_of $SPECS/minimal.json)" -n '{graph: $g, baseVersion: 0}')")"
check "canvas: the deployed process opens on the canvas" true "$(call admin GET /admin/canvas/process/de-nghi-toi-gian | jq '.graph != null and .graph.viewOnly == null')"
check "canvas: a canvas package carries no spec tag" false "$(call admin GET /admin/processes | jq -r '.[] | select(.key=="de-nghi-toi-gian") | .hasSpec')"

# Minimal: form, one approver, paper; a supplement round returns to screening, since there is no lookup step.
title4="Đề nghị tối giản ($run)"
d4=$(def_of nv.minh de-nghi-toi-gian)
before4=$(docs_of nv.minh)
pi4=$(call nv.minh POST /requests "$(jq -nc --arg p "$d4" --arg t "$title4" '{processId:$p, values:{title:$t}}')" | jq -r .process_instance_id)
present "canvas, minimal: the request is started" "$pi4"
check "canvas, minimal: screened with no rule and no AI" hop-le "$(wait_verdict nv.minh "$pi4")"
t4=$(wait_task admin "$title4")
present "canvas, minimal: ban-giam-doc gets the task" "$t4"
check "canvas, minimal: asks for a supplement" 200 "$(status admin POST "/tasks/$t4" '{"values":{"decision":"bo-sung","comment":"Ghi rõ hơn"}}')"
supplement_of() { call nv.minh GET /requests | jq -r --arg pi "$pi4" '.[] | select(.process_instance_id==$pi) | .taskId // empty'; }
s4=$(poll supplement_of)
present "canvas, minimal: the requester gets the supplement" "$s4"
check "canvas, minimal: resubmits" 200 "$(status nv.minh POST "/tasks/$s4" "$(jq -nc --arg t "$title4" '{values:{title:$t}}')")"
next_task() { local id; id=$(task_titled admin "$title4"); [ "$id" != "$t4" ] && echo "$id"; }
t4b=$(poll next_task)
present "canvas, minimal: back at the approver after screening" "$t4b"
check "canvas, minimal: approves" 200 "$(status admin POST "/tasks/$t4b" '{"values":{"decision":"duyet"}}')"
present "canvas, minimal: a paper is issued" "$(newest_doc nv.minh "$before4")"

# Company shape: the staff member's unit head, or Ban Giám đốc for a person not in the staff list.
check "canvas: the company spec deploys" de-nghi-cong-ty "$(design $SPECS/company.json | jq -r .key)"
title5="Đề nghị công ty ($run)"
d5=$(def_of nv.minh de-nghi-cong-ty)
before5=$(docs_of nv.minh)
pi5=$(call nv.minh POST /requests "$(jq -nc --arg p "$d5" --arg t "$title5" '{processId:$p, values:{title:$t, muc1:1000}}')" | jq -r .process_instance_id)
t5=$(wait_task tp.hung "$title5")
present "canvas, company: the head of the unit gets the task" "$t5"
check "canvas, company: the head approves" 200 "$(status tp.hung POST "/tasks/$t5" '{"values":{"decision":"duyet"}}')"
present "canvas, company: approved by the head is enough for a paper" "$(newest_doc nv.minh "$before5")"
title6="Đề nghị người ngoài danh sách ($run)"
before6=$(docs_of admin)
pi6=$(call admin POST /requests "$(jq -nc --arg p "$d5" --arg t "$title6" '{processId:$p, values:{title:$t, muc1:1000}}')" | jq -r .process_instance_id)
check "canvas, company: not in the staff list reads khong-du-dieu-kien" khong-du-dieu-kien "$(wait_verdict admin "$pi6")"
t6=$(wait_task admin "$title6")
present "canvas, company: not in the staff list goes to ban-giam-doc" "$t6"
check "canvas, company: ban-giam-doc approves with a note" 200 "$(status bgd.an POST "/tasks/$t6" '{"values":{"decision":"duyet","exceptionNote":"Gửi thay"}}')"
present "canvas, company: the exception issues a paper" "$(newest_doc admin "$before6")"

# Try-out: typed values, own record, nothing left on the platform, and a personal source never read by a typed key.
try5() { jq -c --argjson g "$(graph_of $SPECS/company.json)" --argjson rest "$1" -n '{graph: $g, baseVersion: null} + $rest'; }
values5='{"title":"x","muc1":1}'
walks() { jq -r '[.path[].node] | join(" ")'; }
check "try: typed found goes to the head" true "$(call admin POST /admin/canvas/try "$(try5 "{\"values\":$values5,\"looked\":{\"cb\":{\"found\":true,\"columns\":{\"nhom_truong_don_vi\":\"tp-x\"}}}}")" | walks | grep -q buoc1Review && echo true || echo false)"
own_walk=$(call admin POST /admin/canvas/try "$(try5 "{\"values\":$values5,\"looked\":{},\"useOwnRecord\":true}")" | walks)
check "try: my own record (none) goes to ban-giam-doc" true "$(grep -q buoc2Review <<<"$own_walk" && ! grep -q buoc1Review <<<"$own_walk" && echo true || echo false)"
check "try: a personal source is not read by a typed key" 400 "$(status admin POST /admin/canvas/try "$(try5 "{\"values\":$values5,\"looked\":{},\"readKeys\":{\"cb\":\"nv.minh\"}}")")"
check "try: no draft table stays behind" 0 "$(curl -s -H "Authorization: Bearer $svc" "$GW/workflow-dmn/dmn-repository/deployments?nameLike=nhap%25&size=100" | jq .total)"

# A source unregistered under a running process: three failed lookups, one dead-letter job, the list says so, and moving
# the job back after restoring the source lets the request go on. About 3 minutes: the worker retries a minute apart.
restore_source() { sql "UPDATE api.nguon_du_lieu SET view='can_bo' WHERE view='can_bo_tam'" >/dev/null; }
trap restore_source EXIT
sql "UPDATE api.nguon_du_lieu SET view='can_bo_tam' WHERE view='can_bo'" >/dev/null
title7="Đề nghị khi mất nguồn ($run)"
pi7=$(call nv.minh POST /requests "$(jq -nc --arg p "$d5" --arg t "$title7" '{processId:$p, values:{title:$t, muc1:1}}')" | jq -r .process_instance_id)
# The wait outlives an access token, so each try signs in again.
dead_letters() { local n; tokens[admin]=$(token quan.tri); n=$(call admin GET /admin/processes | jq '.[] | select(.key=="de-nghi-cong-ty") | .health.deadLetters'); [ "${n:-0}" -gt 0 ] 2>/dev/null && echo "$n"; }
check "dead letter: the admin list marks the process with one job" 1 "$(POLL_TRIES=100 poll dead_letters)"
restore_source
# Everyone the rest of the script calls: their tokens may have expired during the wait.
tokens[admin]=$(token quan.tri); tokens[tp.hung]=$(token tp.hung); tokens[nv.minh]=$(token nv.minh)
svc=$(curl -s $KC/realms/placetflow/protocol/openid-connect/token -d grant_type=client_credentials -d client_id=placetflow-bff --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token)
job=$(curl -s -H "Authorization: Bearer $svc" "$GW/workflow/management/deadletter-jobs?processInstanceId=$pi7" | jq -r '.data[0].id // empty')
present "dead letter: the job is found by its instance" "$job"
check "dead letter: the job moves back" 204 "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $svc" -H 'Content-Type: application/json' -d '{"action":"move"}' "$GW/workflow/management/deadletter-jobs/$job")"
present "dead letter: the request reaches the head of the unit" "$(wait_task tp.hung "$title7")"
check "dead letter: the admin list no longer marks the process" 0 "$(call admin GET /admin/processes | jq '.[] | select(.key=="de-nghi-cong-ty") | .health.deadLetters')"
trap - EXIT

# --- 8. The ledger.
check "the ledger verifies" true "$(sql 'SELECT api.verify_ledger()' | jq -r .ok)"

# --- 9. The wording guard: nothing a company can reach holds a school word.
title4="Đề nghị kiểm tra từ ngữ ($run)"
call nv.minh POST /requests "$(jq -nc --arg p "$def" --arg t "$title4" '{processId:$p, values:{title:$t, note:"Kiểm tra từ ngữ."}}')" >/dev/null
task4=$(wait_task tp.hung "$title4")
present "the guard has an open task to read" "$task4"
pdf=$(mktemp)
curl -s -o "$pdf" -H "Authorization: Bearer ${tokens[nv.minh]}" "$APP/documents/$doc_id/pdf"
if ADMIN_TOKEN=${tokens[admin]} STAFF_TOKEN=${tokens[nv.minh]} TASK_TOKEN=${tokens[tp.hung]} TASK_ID=$task4 DOC_ID=$doc_id PDF_FILE=$pdf node scripts/wording-guard.mts; then
  check "no school word anywhere" true true
else
  check "no school word anywhere" true false
fi
rm -f "$pdf"
check "the head closes the guard's task" 200 "$(status tp.hung POST "/tasks/$task4" '{"values":{"decision":"tu-choi","comment":"Chỉ để kiểm tra"}}')"
# --- 10. A rename: a new paper carries the new name and word, and an old one keeps its own.
check "settings: staff may not change them" 403 "$(status nv.minh PUT /admin/config '{"orgName":null,"terms":{},"printNationalHeader":true}')"
NEW_ORG="Công ty Đổi Tên ($run)"
check "settings: ban-giam-doc changes them" 200 "$(status admin PUT /admin/config "$(jq -nc --arg n "$NEW_ORG" '{orgName:$n, terms:{hoSo:"phiếu yêu cầu"}, printNationalHeader:false}')")"
check "settings: a bad name is refused" 400 "$(status admin PUT /admin/config '{"orgName":"a\"b","terms":{},"printNationalHeader":true}')"
check "settings: everyone reads the new name" "$NEW_ORG" "$(call nv.minh GET /config | jq -r .orgName)"
title5="Đề nghị sau khi đổi tên ($run)"
docs_now=$(call nv.minh GET /documents | jq length)
call nv.minh POST /requests "$(jq -nc --arg p "$def" --arg t "$title5" '{processId:$p, values:{title:$t, note:"Giấy mới mang tên mới."}}')" >/dev/null
task5=$(wait_task tp.hung "$title5")
check "the head approves after the rename" 200 "$(status tp.hung POST "/tasks/$task5" '{"values":{"decision":"duyet"}}')"
doc5=$(newest_doc nv.minh "$docs_now")
present "the paper after the rename" "$doc5"
pdf=$(mktemp)
curl -s -o "$pdf" -H "Authorization: Bearer ${tokens[nv.minh]}" "$APP/documents/$doc5/pdf"
text5=$(pdftotext -enc UTF-8 -layout "$pdf" - 2>/dev/null | tr '\n' ' ' | tr -s ' ')
rm -f "$pdf"
check "the new paper shows the new name" true "$(grep -qF "$NEW_ORG" <<<"$text5" && echo true || echo false)"
check "the new paper shows the new word" true "$(grep -qF 'Nội dung phiếu yêu cầu' <<<"$text5" && echo true || echo false)"
check "the new paper has no national header when switched off" false "$(grep -qF 'CỘNG HÒA' <<<"$text5" && echo true || echo false)"
check "its verification page shows the same name" "$NEW_ORG" "$(curl -s "$PUB/public/verify/$doc5" | jq -r .org_name)"
check "the older paper keeps its name" "$ORG" "$(curl -s "$PUB/public/verify/$doc_id" | jq -r .org_name)"
check "the ledger still verifies" true "$(sql 'SELECT api.verify_ledger()' | jq -r .ok)"
check "settings: restored at the end" 200 "$(restore)"
check "settings: the name is ORG_NAME after the restore" "$ORG" "$(call admin GET /config | jq -r .orgName)"
# --- 11. User administration: BFF /api/users* and the gateway's /identity/* (realm placetflow only, placetflow-users only).
GW=$PUB
KC_ADMIN=$(curl -s "$KC_ADMIN_URL/realms/master/protocol/openid-connect/token" -d grant_type=password -d client_id=admin-cli \
  -d username=admin --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" | jq -r '.access_token // empty')
present "users: the Keycloak master admin signs in" "$KC_ADMIN"
kca() { curl -s -H "Authorization: Bearer $(master_token)" -H 'Content-Type: application/json' "$@"; }
drop_users() { # the e2e.* accounts may be left by an earlier run or a failed one
  local n id
  for n in e2e.tam e2e.tam2 e2e.x service-account-e2e; do
    id=$(kca "$KC_ADMIN_URL/admin/realms/placetflow/users?username=$n&exact=true" | jq -r '.[0].id // empty')
    [ -z "$id" ] || kca -X DELETE "$KC_ADMIN_URL/admin/realms/placetflow/users/$id" -o /dev/null
  done
}
drop_users
trap drop_users EXIT
BFF_TOKEN=$(curl -s $KC/realms/placetflow/protocol/openid-connect/token -d grant_type=client_credentials -d client_id=placetflow-bff \
  --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r '.access_token // empty')
present "users: the placetflow-bff service token" "$BFF_TOKEN"
idstatus() { curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $1" "$GW/identity/users"; }
check "users: gateway /identity refuses the placetflow-bff token" 403 "$(idstatus "$BFF_TOKEN")"
check "users: gateway /identity refuses a normal user token" 403 "$(idstatus "${tokens[nv.minh]}")"
master=$(idstatus "$KC_ADMIN")
check "users: gateway /identity refuses the master admin token" true "$([ "$master" = 401 ] || [ "$master" = 403 ] && echo true || echo false)"
check "users: gateway /identity refuses no token" 401 "$(curl -s -o /dev/null -w '%{http_code}' "$GW/identity/users")"
check "users: quan.tri lists users" 200 "$(status admin GET /users)"
check "users: nv.minh may not list users" 403 "$(status nv.minh GET /users)"
tam=$(call admin POST /users '{"username":"e2e.tam","firstName":"Tam","lastName":"E2E","email":"e2e.tam@example.org","roles":["nhan-vien"]}')
tam_id=$(jq -r '.id // empty' <<<"$tam")
present "users: e2e.tam is created through the BFF" "$tam_id"
check "users: creating it again is a conflict" 409 "$(status admin POST /users '{"username":"e2e.tam","firstName":"Tam","lastName":"E2E","email":"e2e.tam2@example.org","roles":[]}')"
check "users: an unknown role is refused" 400 "$(status admin POST /users '{"username":"e2e.tam2","firstName":"T","lastName":"E","email":"e2e.tam2@example.org","roles":["khong-co"]}')"
check "users: a bad username is refused" 400 "$(status admin POST /users '{"username":"A B","firstName":"T","lastName":"E","email":"e2e.tam2@example.org","roles":[]}')"
check "users: an account without an email is refused" 400 "$(status admin POST /users '{"username":"e2e.tam2","firstName":"T","lastName":"E","email":"","roles":[]}')"
# A permanent password through the admin API, so the account can get a token like any other user.
kca -X PUT "$KC_ADMIN_URL/admin/realms/placetflow/users/$tam_id/reset-password" -o /dev/null \
  -d "$(jq -nc --arg p "$DEMO_USER_PASSWORD" '{type:"password",value:$p,temporary:false}')"
tokens[e2e.tam]=$(token e2e.tam)
present "users: e2e.tam signs in" "${tokens[e2e.tam]}"
check "users: e2e.tam (nhan-vien) may not list users" 403 "$(status e2e.tam GET /users)"
check "users: e2e.tam may not create users" 403 "$(status e2e.tam POST /users '{"username":"e2e.x","firstName":"T","lastName":"E","email":"e2e.x@example.org","roles":[]}')"
check "users: gateway /identity refuses e2e.tam's token" 403 "$(idstatus "${tokens[e2e.tam]}")"
profile() { call admin GET '/users?q=e2e.tam' | jq -c '.rows[0]|[.firstName,.lastName,.email]'; }
check "users: quan.tri edits e2e.tam" 200 "$(status admin PUT "/users/$tam_id" '{"firstName":"Tạm","lastName":"E2E","email":"e2e.tam@example.org","roles":["nhan-vien"]}')"
check "users: the edit keeps the name and email" '["Tạm","E2E","e2e.tam@example.org"]' "$(profile)"
check "users: disabling e2e.tam" 200 "$(status admin POST "/users/$tam_id/enabled" '{"enabled":false}')"
check "users: locking keeps the name and email" '["Tạm","E2E","e2e.tam@example.org"]' "$(profile)"
check "users: a disabled account cannot sign in" refused "$([ -z "$(token e2e.tam)" ] && echo refused || echo signed-in)"
check "users: the list shows it disabled" false "$(call admin GET '/users?q=e2e.tam' | jq '.rows[0].enabled')"
check "users: enabling e2e.tam" 200 "$(status admin POST "/users/$tam_id/enabled" '{"enabled":true}')"
check "users: unlocking keeps the name and email" '["Tạm","E2E","e2e.tam@example.org"]' "$(profile)"
check "users: an enabled account signs in again" true "$([ -n "$(token e2e.tam)" ] && echo true || echo false)"
check "users: setting a temporary password" 200 "$(status admin POST "/users/$tam_id/password" '{"password":"Tam-Tạm-2026!"}')"
check "users: the temporary password cannot be used before it is changed" refused "$([ -z "$(token e2e.tam)" ] && echo refused || echo signed-in)"
found=$(call admin GET '/users?q=e2e.tam')
check "users: search shows e2e.tam enabled" true "$(jq '.rows[0].enabled' <<<"$found")"
check "users: search shows only the nhan-vien role" '["nhan-vien"]' "$(jq -c '.rows[0].roles' <<<"$found")"
check "users: no service account in the list" 0 "$(call admin GET '/users?q=service-account' | jq '.rows | length')"
qt_id=$(call admin GET '/users?q=quan.tri' | jq -r '[.rows[]|select(.username=="quan.tri")][0].id')
check "users: quan.tri cannot lock themselves" 400 "$(status admin POST "/users/$qt_id/enabled" '{"enabled":false}')"
qt_on=$(kca "$KC_ADMIN_URL/admin/realms/placetflow/users/$qt_id" | jq -r '.enabled')
[ "$qt_on" = true ] || kca -X PUT "$KC_ADMIN_URL/admin/realms/placetflow/users/$qt_id" -o /dev/null -d '{"enabled":true}'
check "users: quan.tri is still enabled after the self-lock probe" true "$qt_on"
drop_users
trap 'drop_users; drop_roles' EXIT
check "users: e2e.tam is removed at the end" 0 "$(call admin GET '/users?q=e2e.tam' | jq '.rows | length')"

# The identity allowlist for the account that runs the screens (placetflow-users), and the role admin through the BFF.
USERS_TOKEN=$(curl -s $KC/realms/placetflow/protocol/openid-connect/token -d grant_type=client_credentials -d client_id=placetflow-users \
  --data-urlencode "client_secret=$USERS_CLIENT_SECRET" | jq -r '.access_token // empty')
present "identity: the placetflow-users service token" "$USERS_TOKEN"
gw() { curl -s -o /dev/null -w '%{http_code}' -X "$1" -H "Authorization: Bearer $USERS_TOKEN" "$GW/identity$2"; }
gwx() { # refused by the gateway itself (403 and its own message), not by Keycloak behind it; $3 is an optional JSON body
  local out; out=$(curl -s -w '\n%{http_code}' -X "$1" -H "Authorization: Bearer $USERS_TOKEN" ${3:+-H 'Content-Type: application/json' -d "$3"} "$GW/identity$2")
  [ "${out##*$'\n'}" = 403 ] && grep -qF 'identity path not allowed' <<<"$out" && echo 403 || echo "not refused by the gateway: ${out//$'\n'/ }"
}
minh_id=$(kca "$KC_ADMIN_URL/admin/realms/placetflow/users?username=nv.minh&exact=true" | jq -r '.[0].id')
check "identity: GET /users" 200 "$(gw GET /users)"
check "identity: GET /roles" 200 "$(gw GET /roles)"
check "identity: GET /roles/nhan-vien/users" 200 "$(gw GET /roles/nhan-vien/users)"
check "identity: GET /users/<uuid>" 200 "$(gw GET "/users/$minh_id")"
check "identity: GET /clients is refused" 403 "$(gwx GET /clients)"
check "identity: PUT / is refused" 403 "$(gwx PUT /)"
check "identity: DELETE /roles/nhan-vien is refused" 403 "$(gwx DELETE /roles/nhan-vien)"
check "identity: DELETE on a user is refused" 403 "$(gwx DELETE "/users/$minh_id")"
check "identity: an extra path segment is refused" 403 "$(gwx GET "/users/$minh_id/groups")"
check "identity: a non-uuid id is refused" 403 "$(gwx GET /users/abc)"
check "identity: a 61-character role code is refused" 403 "$(gwx GET "/roles/$(printf 'a%.0s' $(seq 61))")"
check "identity: a new role bundling admin roles is refused" 403 \
  "$(gwx POST /roles '{"name":"e2e-gop","composite":true,"composites":{"client":{"realm-management":["manage-users"]}}}')"
check "identity: a new user carrying a password is refused" 403 "$(gwx POST /users '{"username":"e2e.x","credentials":[{"type":"password","value":"x"}]}')"
check "identity: a user update with attributes is refused" 403 "$(gwx PUT "/users/$minh_id" '{"username":"nv.minh","attributes":{"x":["y"]}}')"
check "identity: a role body that is not JSON is refused" 403 "$(gwx POST /roles 'name=e2e-x')"
check "identity: a service-account-* user is refused" 403 "$(gwx POST /users '{"username":"Service-Account-e2e"}')"

rr=$(call admin POST /role-admin '{"ten":"E2E Kế toán","phong_ban":"E2E"}')
check "roles: creating E2E Kế toán gives the code e2e-ke-toan" e2e-ke-toan "$(jq -r .ma <<<"$rr")"
check "roles: it exists in Keycloak" 200 "$(kca -o /dev/null -w '%{http_code}' "$KC_ADMIN_URL/admin/realms/placetflow/roles/e2e-ke-toan")"
check "roles: the list shows it as custom" custom "$(call admin GET /role-admin | jq -r '.rows[]|select(.ma=="e2e-ke-toan")|.kind')"
check "roles: renaming it" 200 "$(status admin PUT /role-admin/e2e-ke-toan '{"ten":"E2E Kế toán trưởng","phong_ban":"E2E"}')"
check "roles: the new name is stored" "E2E Kế toán trưởng" "$(sql "SELECT ten FROM api.vai_tro WHERE ma='e2e-ke-toan'")"
check "roles: an unknown role is 404" 404 "$(status admin PUT /role-admin/e2e-khong-co '{"ten":"X","phong_ban":""}')"
check "roles: a unit's role is renamed on the Units page" 400 "$(status admin PUT "/role-admin/$unit_role" '{"ten":"X","phong_ban":""}')"
check "roles: staff may not use role admin" 403 "$(status nv.minh GET /role-admin)"
drop_roles
check "roles: e2e-ke-toan is removed at the end" 0 "$(sql "SELECT count(*) FROM api.vai_tro WHERE ma LIKE 'e2e-%'")"
check "roles: and gone from Keycloak" 404 "$(kca -o /dev/null -w '%{http_code}' "$KC_ADMIN_URL/admin/realms/placetflow/roles/e2e-ke-toan")"

[ "$fail" = 0 ] && echo "All checks passed" || echo "Some checks FAILED"
exit $fail
