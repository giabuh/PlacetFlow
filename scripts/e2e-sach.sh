#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# End-to-end check of a clean deployment (DEMO_DATA=false) with an organization that is not a school: nothing of the
# demo is present, the example in app/examples/de-nghi-chung/ is imported and deployed the way a real organization
# would, people are added through Keycloak's admin REST API (the same thing the admin console does), and a request
# runs through to a paper with the organization's name that verifies in public.
# Safe to run again on the same stack: imports are upserts and the Keycloak users and roles may already exist.
# Run it with the same environment as `docker compose` (COMPOSE_PROJECT_NAME, DEMO_DATA=false, KEYCLOAK_REALM_FILE, ORG_NAME).
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

PUB=http://localhost:8000
APP=$PUB/api
KC=http://localhost:8080
EX=app/examples/de-nghi-chung

if [ "$(docker compose exec -T app printenv DEMO_DATA 2>/dev/null | tr -d '\r')" != false ]; then
  echo "Refusing to run: the running app container does not have DEMO_DATA=false (start it with DEMO_DATA=false," >&2
  echo "KEYCLOAK_REALM_FILE=./platform/keycloak/realm-sach.json and ORG_NAME, on empty volumes; see docs/guides/dung-cho-to-chuc.md)." >&2
  exit 2
fi
ORG=$(docker compose exec -T app printenv ORG_NAME | tr -d '\r')
[ -n "$ORG" ] || { echo "The app container has no ORG_NAME" >&2; exit 2; }

fail=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (expected $2, got $3)"; fail=1; fi; }
token() {
  curl -s $KC/realms/dxos/protocol/openid-connect/token -d grant_type=password \
    -d client_id=dxos-web -d "username=$1" --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r '.access_token // empty'
}
api() { # user method path [body] [curl options...]
  curl -s "${@:5}" -X "$2" -H "Authorization: Bearer ${tokens[$1]}" -H 'Content-Type: application/json' ${4:+-d "$4"} "$APP$3"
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
present "quan.tri signs in with DEMO_USER_PASSWORD" "${tokens[admin]}"
# The stored name and words persist in the volume and this script promises to be safe to rerun: start from the defaults.
restore() { status admin PUT /admin/config '{"orgName":null,"terms":{},"printNationalHeader":true}'; }
check "settings: back to the defaults" 200 "$(restore)"
check "settings: the name is ORG_NAME again" "$ORG" "$(call admin GET /config | jq -r .orgName)"
check "registry: 3 roles on a clean deployment, plus what this script imported" true \
  "$(sql "SELECT string_agg(ma, ',' ORDER BY ma) FROM api.vai_tro" | grep -qE '^ban-giam-doc,nhan-vien,quan-tri-quy-trinh(,tp-hanh-chinh)?$' && echo true || echo false)"
check "registry: 2 sources on a clean deployment" can_bo,dinh_muc_con_lai "$(sql "SELECT string_agg(view, ',' ORDER BY view) FROM api.nguon_du_lieu")"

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

# --- 2. Import the organization's units and staff.
./scripts/import-csv.sh ns_don_vi $EX/don-vi.csv >/dev/null
./scripts/import-csv.sh ns_can_bo $EX/can-bo.csv >/dev/null
check "import: units" "$(($(grep -c . $EX/don-vi.csv) - 1))" "$(sql 'SELECT count(*) FROM nhan_su.don_vi')"
check "import: staff" "$(($(grep -c . $EX/can-bo.csv) - 1))" "$(sql 'SELECT count(*) FROM nhan_su.can_bo')"
./scripts/import-csv.sh ns_can_bo $EX/can-bo.csv >/dev/null
check "import: a second import does not duplicate" "$(($(grep -c . $EX/can-bo.csv) - 1))" "$(sql 'SELECT count(*) FROM nhan_su.can_bo')"
./scripts/import-csv.sh vai_tro $EX/vai-tro.csv >/dev/null
check "import: a unit with no head falls back to ban-giam-doc" ban-giam-doc "$(sql "SELECT nhom_truong_don_vi FROM api.can_bo WHERE ma_cb='nv.lan'")"

# --- 3. quan.tri deploys the example.
deployed=$(ADMIN_USER=quan.tri ./scripts/deploy-process.sh $EX/de-nghi-chung.bpmn20.xml $EX/de-nghi-chung.*.dmn | jq -r .key)
check "quan.tri deploys the example" de-nghi-chung "$deployed"
check "the admin lists the example" 1 "$(call admin GET /admin/processes | jq '[.[] | select(.key=="de-nghi-chung")] | length')"

# --- 4. People, through Keycloak's admin REST API (what the admin console does).
kc_admin=$(curl -s $KC/realms/master/protocol/openid-connect/token -d grant_type=password -d client_id=admin-cli \
  -d username=admin --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" | jq -r '.access_token // empty')
present "Keycloak admin signs in" "$kc_admin"
kc() { curl -s -H "Authorization: Bearer $kc_admin" -H 'Content-Type: application/json' "$@"; }
KR=$KC/admin/realms/dxos
role() { # name: creates the realm role unless it exists
  [ "$(kc -o /dev/null -w '%{http_code}' "$KR/roles/$1")" = 200 ] ||
    kc -o /dev/null -X POST "$KR/roles" -d "$(jq -nc --arg n "$1" '{name:$n}')"
}
head_role=$(sed -n 2p $EX/don-vi.csv | cut -d, -f3)
role "$head_role"
while IFS=, read -r ma ho_ten don_vi _ chuc_vu; do
  id=$(kc "$KR/users?username=$ma&exact=true" | jq -r '.[0].id // empty')
  if [ -z "$id" ]; then
    first_name=${ho_ten##* }; last_name=${ho_ten% *}
    kc -o /dev/null -X POST "$KR/users" -d "$(jq -nc --arg u "$ma" --arg f "$first_name" --arg l "$last_name" \
      '{username:$u, email:($u+"@example.com"), firstName:$f, lastName:$l, enabled:true, emailVerified:true}')"
    id=$(kc "$KR/users?username=$ma&exact=true" | jq -r '.[0].id // empty')
  fi
  kc -o /dev/null -X PUT "$KR/users/$id/reset-password" -d "$(jq -nc --arg p "$DEMO_USER_PASSWORD" '{type:"password", value:$p, temporary:false}')"
  roles=nhan-vien; [ "$chuc_vu" = "Trưởng phòng" ] && roles="$roles $head_role"
  kc -o /dev/null -X POST "$KR/users/$id/role-mappings/realm" \
    -d "$(for r in $roles; do kc "$KR/roles/$r"; done | jq -sc '[.[] | {id, name}]')"
  tokens[$ma]=$(token "$ma")
  present "Keycloak user $ma signs in" "${tokens[$ma]}"
done < <(tail -n +2 $EX/can-bo.csv)

check "role labels: the head's role has the imported label" "Trưởng phòng Hành chính" "$(call tp.hung GET /roles | jq -r '.[] | select(.ma=="tp-hanh-chinh") | .ten')"

# --- 5. A request, its approval, the issued paper.
run=$(date +%s)
def=$(call nv.minh GET /processes | jq -r '.[] | select(.key=="de-nghi-chung") | .id')
present "staff member sees de-nghi-chung" "$def"
check "the head of another unit does not decide for this unit" 0 "$(call nv.lan GET /tasks | jq length)"
verdict_of() { call "$1" GET /requests | jq -r --arg pi "$2" '.[] | select(.process_instance_id==$pi) | .aiVerdict'; }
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

# A unit without a head goes to ban-giam-doc, which quan.tri holds; a rejection ends the request without a paper.
title2="Đề nghị mua văn phòng phẩm ($run)"
pi2=$(call nv.lan POST /requests "$(jq -nc --arg p "$def" --arg t "$title2" '{processId:$p, values:{title:$t, note:"Giấy in và bút."}}')" | jq -r .process_instance_id)
task2=$(wait_task admin "$title2")
present "a unit without a head: ban-giam-doc gets the task" "$task2"
check "ban-giam-doc rejects it" 200 "$(status admin POST "/tasks/$task2" '{"values":{"decision":"tu-choi","comment":"Chưa cần"}}')"

# A sender missing from the staff list (quan.tri has no row in can_bo): Ban Giám đốc decides, with the reason shown.
title3="Đề nghị của người ngoài danh sách ($run)"
docs_admin=$(call admin GET /documents | jq length)
pi3=$(call admin POST /requests "$(jq -nc --arg p "$def" --arg t "$title3" '{processId:$p, values:{title:$t, note:"Gửi từ tài khoản quản trị."}}')" | jq -r .process_instance_id)
check "sender not in the staff list: khong-du-dieu-kien" khong-du-dieu-kien "$(wait_verdict admin "$pi3")"
task3=$(wait_task admin "$title3")
present "sender not in the staff list: the task is in ban-giam-doc's inbox" "$task3"
check "sender not in the staff list: the reason is shown" 1 "$(call admin GET /requests | jq -r --arg pi "$pi3" '.[] | select(.process_instance_id==$pi) | .aiReview' | grep -cF 'Người gửi chưa có trong danh sách nhân sự')"
# The note is enforced when the paper is issued: without it the approval is accepted, nothing is issued, and the task
# comes back to the approvers.
check "approving without an exception note issues nothing" 200 "$(status admin POST "/tasks/$task3" '{"values":{"decision":"duyet"}}')"
returned_task() { local id; id=$(task_titled admin "$title3"); [ "$id" != "$task3" ] && echo "$id"; }
task3b=$(POLL_TRIES=20 poll returned_task)
present "without the note the task returns to ban-giam-doc" "$task3b"
check "without the note no paper is issued" "$docs_admin" "$(call admin GET /documents | jq length)"
check "approving with an exception note" 200 "$(status admin POST "/tasks/$task3b" '{"values":{"decision":"duyet","exceptionNote":"Quản trị viên gửi thay, đã kiểm tra"}}')"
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
text=$(pdftotext -layout "$pdf" - 2>/dev/null | tr '\n' ' ' | tr -s ' ')
rm -f "$pdf"
check "the paper names the organization" true "$(grep -qF "$ORG" <<<"$text" && echo true || echo false)"
check "the paper carries the ledger anchor (Mốc sổ ghi)" true "$(grep -qF 'Mốc sổ ghi' <<<"$text" && echo true || echo false)"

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

# --- 8. The ledger.
check "the ledger verifies" true "$(sql 'SELECT api.verify_ledger()' | jq -r .ok)"

# --- 9. The wording guard: nothing a company can reach holds a school word.
title4="Đề nghị kiểm tra từ ngữ ($run)"
call nv.minh POST /requests "$(jq -nc --arg p "$def" --arg t "$title4" '{processId:$p, values:{title:$t, note:"Kiểm tra từ ngữ."}}')" >/dev/null
task4=$(wait_task tp.hung "$title4")
present "the guard has an open task to read" "$task4"
pdf=$(mktemp)
curl -s -o "$pdf" -H "Authorization: Bearer ${tokens[nv.minh]}" "$APP/documents/$doc_id/pdf"
if ADMIN_TOKEN=${tokens[admin]} STAFF_TOKEN=${tokens[nv.minh]} TASK_TOKEN=${tokens[tp.hung]} TASK_ID=$task4 DOC_ID=$doc_id PDF_FILE=$pdf node scripts/wording-guard.mjs; then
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
text5=$(pdftotext -layout "$pdf" - 2>/dev/null | tr '\n' ' ' | tr -s ' ')
rm -f "$pdf"
check "the new paper shows the new name" true "$(grep -qF "$NEW_ORG" <<<"$text5" && echo true || echo false)"
check "the new paper shows the new word" true "$(grep -qF 'Nội dung phiếu yêu cầu' <<<"$text5" && echo true || echo false)"
check "the new paper has no national header when switched off" false "$(grep -qF 'CỘNG HÒA' <<<"$text5" && echo true || echo false)"
check "its verification page shows the same name" "$NEW_ORG" "$(curl -s "$PUB/public/verify/$doc5" | jq -r .org_name)"
check "the older paper keeps its name" "$ORG" "$(curl -s "$PUB/public/verify/$doc_id" | jq -r .org_name)"
check "the ledger still verifies" true "$(sql 'SELECT api.verify_ledger()' | jq -r .ok)"
check "settings: restored at the end" 200 "$(restore)"
check "settings: the name is ORG_NAME after the restore" "$ORG" "$(call admin GET /config | jq -r .orgName)"
[ "$fail" = 0 ] && echo "All checks passed" || echo "Some checks FAILED"
exit $fail
