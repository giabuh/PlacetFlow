#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# The sample enterprise (DEMO_ORG=doanh-nghiep) through the app API: the department silos answer in their own naming, an
# expense request is routed by the unit's budget, approved with a slip that lowers the budget, and the slip is revoked so the
# next run starts from the same budget. Needs: scripts/init-env.sh --doanh-nghiep on a fresh install, ./scripts/up.sh.
set -euo pipefail
# Also on Git Bash for Windows: jq.exe ends lines with CRLF, which breaks exact matches and the keys put in URLs; and a
# JSON body given as an argument loses its Vietnamese, so bodies go on stdin.
jq() { command jq "$@" | tr -d '\r'; }
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
[ "${DEMO_ORG:-doanh-nghiep}" = doanh-nghiep ] || { echo "error: .env sets DEMO_ORG=$DEMO_ORG, not the sample enterprise" >&2; exit 1; }
PUB=${DXOS_URL:-http://localhost:9080}
APP=$PUB/api
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (expected $2, got $3)"; fail=1; fi; }
token() {
  curl -sf "$PUB/auth/realms/dxos/protocol/openid-connect/token" -d grant_type=password \
    -d client_id=dxos-web -d "username=$1" --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token
}
call() { # user method path [json]
  local t=${tokens[$1]}
  curl -s -X "$2" -H "Authorization: Bearer $t" -H 'Content-Type: application/json' ${4:+--data-binary @-} "$APP$3" <<<"${4:-}"
}
# Content-Type only with a body: Fastify answers 400 to an empty JSON body (a bare DELETE).
status() { curl -s -o /dev/null -w '%{http_code}' -X "$2" -H "Authorization: Bearer ${tokens[$1]}" \
  ${4:+-H "Content-Type: application/json" --data-binary @-} "$APP$3" <<<"${4:-}"; }

declare -A tokens
for u in nv.kho tp.kho nv.mkt tp.mkt giamdoc qt.hethong; do tokens[$u]=$(token "$u"); done
# The silo gates are service-only, so the checks read them as the database owner, like e2e.sh's sql().
sql() { docker compose exec -T postgres psql -U postgres -Atc "$1"; }
run=$(date +%s)
wait_task() { # user title [tries] -> task id
  local id=
  for _ in $(seq ${3:-40}); do
    id=$(call "$1" GET /tasks | jq -r --arg t "$2" '[.[] | select(.title==$t)][0].id // empty')
    [ -n "$id" ] && break; sleep 3
  done
  echo "$id"
}
doc_ids() { call "$1" GET /documents | jq -r --arg k "$2" '.[]? | select(.process_key==$k) | .id' 2>/dev/null || true; } # user key
wait_new_doc() { # user key earlier-ids -> the id of a document not in earlier-ids
  local id=
  for _ in $(seq 40); do
    id=$(doc_ids "$1" "$2" | grep -vxF -f <(printf '%s\n' "$3" x) | head -1 || true)
    [ -n "$id" ] && break; sleep 3
  done
  echo "$id"
}
kho_left() { sql "SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi = 'kho'"; }

# --- Data islands: each department answers in its own naming and keys.
check "Mua hàng: the vendor by tax code" 1 "$(sql "SELECT count(*) FROM api.mh_ncc WHERE mst = '9900100001'")"
check "Kế toán: the same vendor without a tax code" '' "$(sql "SELECT mst FROM api.kt_doi_tuong WHERE ma_dt = 'DT-001'")"
check "Kho: the vendor typed by hand" 1 "$(sql "SELECT count(*) FROM api.kho_tai_san WHERE ncc_ghi_tay ILIKE '%van khe%'")"
check "old ledger: Marketing approved 510M in 2026" 510000000 "$(sql "SELECT sum(so_tien) FROM api.tc_so_chi_cu WHERE don_vi = 'mkt' AND ket_qua = 'duyet' AND ngay >= '2026-01-01'")"
check "the old ledger counts against Marketing's budget" 90000000 "$(sql "SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi = 'mkt'")"
# PostgREST answers 403 for an authenticated role without the privilege.
check "an employee cannot read the silos" 403 "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer ${tokens[nv.mkt]}" "$PUB/data/mh_ncc")"

# --- Mua sắm: Kho sends 1 000 000 đ, the head of Kho approves, the slip lowers Kho's budget, revoking gives it back.
# The app answers before it has deployed the processes, so wait for the catalog itself.
ms_def=
for _ in $(seq 60); do
  ms_def=$(call nv.kho GET /processes | jq -r '[.[]? | select(.key=="mua-sam") | .id] | last // empty' 2>/dev/null || true)
  [ -n "$ms_def" ] && break; sleep 3
done
check "Kho sees mua-sam" true "$([ -n "$ms_def" ] && echo true)"
submit() { # title amount -> process instance id
  call nv.kho POST /requests "$(jq -nc --arg p "$ms_def" --arg t "$1" --argjson m "$2" \
    '{processId:$p, values:{title:$t, loaiChi:"van-phong-pham", soTien:$m, mstNcc:"9900100002", note:"Kiểm thử e2e"}}')" | jq -r .process_instance_id
}
left_before=$(kho_left)
ms_ok="Văn phòng phẩm Kho ($run)"
ms_seen=$(doc_ids nv.kho mua-sam)
pi_ok=$(submit "$ms_ok" 1000000)
check "the request is accepted" true "$([ -n "$pi_ok" ] && [ "$pi_ok" != null ] && echo true)"
t_ok=$(wait_task tp.kho "$ms_ok")
check "1 000 000 đ goes to the head of Kho" true "$([ -n "$t_ok" ] && echo true)"
check "the director does not see it" 0 "$(call giamdoc GET /tasks | jq --arg t "$ms_ok" '[.[] | select(.title==$t)] | length')"
check "the head of Kho approves" 200 "$(status tp.kho POST "/tasks/$t_ok" '{"values":{"decision":"duyet","comment":"e2e"}}')"
ms_doc=$(wait_new_doc nv.kho mua-sam "$ms_seen")
check "the approval slip is issued to the requester" true "$([ -n "$ms_doc" ] && echo true)"
check "the slip lowered Kho's budget by 1 000 000 đ" "$((left_before - 1000000))" "$(kho_left)"
check "the head of Kho revokes the slip" 200 "$(status tp.kho POST "/documents/$ms_doc/revoke" '{"reason":"Kiểm thử e2e"}')"
check "revoking gives the budget back" "$left_before" "$(kho_left)"

# Fresh tokens: the ones fetched at the start may have expired (300 s) during the long waits above.
for u in nv.kho tp.kho giamdoc; do tokens[$u]=$(token "$u"); done
# --- Routing by budget: 60 000 000 đ from Kho is over its 30 000 000 đ head threshold and goes to the director.
ms_big="Máy chủ Kho ($run)"
submit "$ms_big" 60000000 >/dev/null
t_big=$(wait_task giamdoc "$ms_big")
check "60 000 000 đ goes to the director" true "$([ -n "$t_big" ] && echo true)"
check "the head of Kho does not get it" 0 "$(call tp.kho GET /tasks | jq --arg t "$ms_big" '[.[] | select(.title==$t)] | length')"
check "the director rejects it with a comment" 200 "$(status giamdoc POST "/tasks/$t_big" '{"values":{"decision":"tu-choi","comment":"e2e: không dùng ngân sách"}}')"
check "a rejected request uses no budget" "$left_before" "$(kho_left)"

# Fresh tokens for the integration section (the waits above can outlast a 300 s token).
for u in nv.kho tp.kho qt.hethong ketoan; do tokens[$u]=$(token "$u"); done
# --- Integration (spec 2): the system administrator registers Kho's assets, the head of Kho approves the mapping and confirms
# that "Phan mem Van Khe" is Công ty TNHH Phần mềm Vân Khê; the Kế toán trưởng has the planted bank-account conflict.
# A re-run starts clean: the registration of an earlier run is removed first (404 when there is none).
status qt.hethong DELETE /admin/lien-thong/nguon/kho_tai_san >/dev/null
call qt.hethong POST /admin/ekg/sync '{}' >/dev/null
proposal=$(call qt.hethong POST /admin/lien-thong/goi-y '{"view":"kho_tai_san"}')
check "registration: the AI or the column rules propose a mapping" true \
  "$(echo "$proposal" | jq '(.thuc_the | type) == "string" and (.nguon == "ai" or .nguon == "quy-tac") and (.shapes.het_bao_hanh | type) == "object"')"
kho_entry='{"view":"kho_tai_san","thuc_the":"Asset","khoa":"ma_ts","khai_niem":{"ten":"Asset.name","ncc_ghi_tay":"Asset.vendorName","ngay_mua":"Asset.purchasedAt","het_bao_hanh":"Asset.expiresAt"},"goc":[],"don_vi":"kho"}'
check "registration: only the system administrator registers" 403 "$(status tp.kho POST /admin/lien-thong/nguon "$kho_entry")"
check "registration: saved as pending" cho-xac-nhan "$(call qt.hethong POST /admin/lien-thong/nguon "$kho_entry" | jq -r .state)"
t_src=$(wait_task tp.kho "Xác nhận nguồn dữ liệu: Tài sản (Kho vận)")
check "registration: the head of Kho gets the confirmation" true "$([ -n "$t_src" ] && echo true)"
src_panel=$(call tp.kho GET "/tasks/$t_src/lien-thong")
check "registration: the head reads the meaning of each column" "Ngày hết hạn" \
  "$(echo "$src_panel" | jq -r '.mapping[] | select(.column=="het_bao_hanh") | .conceptLabel')"
check "registration: shapes, never a value" false "$(echo "$src_panel" | jq 'tostring | test("2026-11-25|Phan mem Van Khe")')"
check "registration: the head approves" 200 "$(status tp.kho POST "/tasks/$t_src" '{"values":{"decision":"duyet"}}')"
src_state=
for _ in $(seq 40); do
  src_state=$(sql "SELECT trang_thai FROM api.ekg_nguon WHERE view = 'kho_tai_san'")
  [ "$src_state" = hoat-dong ] && break; sleep 3
done
check "registration: the approval activates the source" hoat-dong "$src_state"
call qt.hethong POST /admin/ekg/sync '{}' >/dev/null
t_vk=$(wait_task tp.kho 'Xác nhận nhà cung cấp: “Phan mem Van Khe” (Kho vận)')
check "match: the head of Kho is asked who Phan mem Van Khe is" true "$([ -n "$t_vk" ] && echo true)"
check "match: Vân Khê is among the candidates" true \
  "$(call tp.kho GET "/tasks/$t_vk/lien-thong" | jq '[.candidates[].key] | index("Vendor:mst:9900100001") != null')"
check "match: a vendor outside the candidates is refused" 400 \
  "$(status tp.kho POST "/tasks/$t_vk" '{"values":{"decision":"dong-y","ungVien":"Vendor:mst:9900100002"}}')"
check "match: the head of Kho confirms Vân Khê" 200 \
  "$(status tp.kho POST "/tasks/$t_vk" '{"values":{"decision":"dong-y","ungVien":"Vendor:mst:9900100001"}}')"
linked=
for _ in $(seq 40); do
  linked=$(sql "SELECT count(*) FROM ekg.lien_ket WHERE view = 'kho_tai_san' AND record_id = 'TS-003' AND trang_thai = 'dong-y'")
  [ "$linked" = 1 ] && break; sleep 3
done
check "match: the confirmed link is stored" 1 "$linked"
call qt.hethong POST /admin/ekg/sync '{}' >/dev/null
t_kt=$(wait_task ketoan 'Dữ liệu lệch: Số tài khoản của Quảng cáo Ánh Dương (mẫu)')
check "conflict: the Kế toán trưởng has the bank-account conflict" true "$([ -n "$t_kt" ] && echo true)"
check "conflict: Mua hàng is the master, Kế toán deviates" "mh_ncc kt_doi_tuong" \
  "$(call ketoan GET "/tasks/$t_kt/lien-thong" | jq -r '"\(.master.view) \(.deviating.view)"')"
check "map: the head of Kho sees Kho's linked assets" true \
  "$(call tp.kho GET /lien-thong/ban-do | jq '[.sources[] | select(.view=="kho_tai_san") | .linked][0] >= 1')"
check "map: an employee does not see the map" 403 "$(status nv.kho GET /lien-thong/ban-do)"

# Fresh tokens: the ones fetched at the start may have expired (300 s) during the long waits above.
for u in nv.mkt tp.mkt qt.hethong; do tokens[$u]=$(token "$u"); done
# --- Impact before approval: the knowledge graph links the silos; Marketing sends the staged request; the head of Marketing
# sees Cao with the shared phone masked; the sender sees nothing; bulk approval leaves it; rejecting it spends no budget.
# Each run leaves one rejected request in the graph, which later demos count as a precedent (DEMO_SCRIPT runs on a fresh install).
synced=$(call qt.hethong POST /admin/ekg/sync '{}')
check "graph: syncs on demand" true "$(echo "$synced" | jq '.nodes > 0')"
check "graph: only the system administrator syncs it" 403 "$(status tp.mkt POST /admin/ekg/sync '{}')"
ms_def=$(call nv.mkt GET /processes | jq -r '.[] | select(.key=="mua-sam") | .id')
ekg_title="Mua bản quyền phần mềm thiết kế (e2e $(date +%s))"
call nv.mkt POST /requests "$(jq -nc --arg p "$ms_def" --arg t "$ekg_title" \
  '{processId:$p, values:{title:$t, loaiChi:"phan-mem", soTien:45000000, mstNcc:"9900100001", note:"Gia hạn 12 tháng cho nhóm thiết kế"}}')" >/dev/null
ekg_task=$(wait_task tp.mkt "$ekg_title")
check "impact: the staged request reaches the head of Marketing" true "$([ -n "$ekg_task" ] && echo true)"
impact=$(call tp.mkt GET "/tasks/$ekg_task/impact")
check "impact: Cao" cao "$(echo "$impact" | jq -r .level)"
# TS-003 is valid until 25/11/2026: after that day the factor is rightly gone (docs/LIMITATIONS.md).
if [[ "$(TZ=Asia/Ho_Chi_Minh date +%F)" < 2026-11-26 ]]; then
  check "impact: Kho holds the licence bought from Vân Khê" TS-003 \
    "$(echo "$impact" | jq -r '.factors[] | select(.code=="anomaly.assetHeld") | .facts.asset')"
fi
check "impact: the vendor shares a phone with an employee, masked" "cao 456" \
  "$(echo "$impact" | jq -r '.factors[] | select(.code=="anomaly.sharedContact") | "\(.level) \(.facts.tail)"')"
check "impact: no contact value leaves the server" false "$(echo "$impact" | jq 'tostring | test("0908 ?123 ?456|thu\\.tran@|0711 ?0000 ?1003")')"
check "impact: the summary says who wrote it" true "$(echo "$impact" | jq '.summary.by == "ai" or .summary.by == "template"')"
check "inbox: the task carries its level" cao "$(call tp.mkt GET /tasks | jq -r --arg id "$ekg_task" '.[] | select(.id==$id) | .impactLevel')"
check "impact: the sender cannot see it" 403 "$(status nv.mkt GET "/tasks/$ekg_task/impact")"
# --- Hỏi đáp (spec 9): the head of Marketing asks about spending; every citation opens as that user; Kho's employee is shown
# no other unit's budget and nothing it cannot open; similar requests answer on an expense review task.
hd_q='Năm nay phòng mình đã chi bao nhiêu cho quảng cáo, nhà cung cấp nào nhiều nhất?'
hd_body=$(jq -nc --arg q "$hd_q" '{cauHoi:$q}')
check "hoi-dap: the head of Marketing may ask" true "$(call tp.mkt GET /hoi-dap/quyen | jq .xem)"
hd=$(call tp.mkt POST /hoi-dap "$hd_body")
check "hoi-dap: an answer comes back" true "$(echo "$hd" | jq '(.answer.text | length) > 0')"
check "hoi-dap: no vendor key or long number in the answer" false "$(echo "$hd" | jq '.answer.text | test("Vendor:(stk|mst):|[0-9]{9,}")')"
check "hoi-dap: the answer cites at least one open node" true "$(echo "$hd" | jq '[.citations[] | select(.open)] | length > 0')"
for k in $(echo "$hd" | jq -r '.citations[] | select(.open) | .key'); do
  check "hoi-dap: tp.mkt opens $k" 200 "$(status tp.mkt GET "/hoi-dap/nut/$(jq -rn --arg k "$k" '$k|@uri')")"
done
hd=$(call nv.kho POST /hoi-dap "$hd_body")
check "hoi-dap: Kho's employee gets an answer" true "$(echo "$hd" | jq '(.answer.text | length) > 0')"
check "hoi-dap: no vendor key or long number in Kho's answer" false "$(echo "$hd" | jq '.answer.text | test("Vendor:(stk|mst):|[0-9]{9,}")')"
check "hoi-dap: Kho's employee is cited no Budget of another unit" 0 "$(echo "$hd" | jq '[.citations[] | select(.key | startswith("Budget:") and (startswith("Budget:kho:") | not))] | length')"
for k in $(echo "$hd" | jq -r '.citations[] | select(.open) | .key'); do
  check "hoi-dap: nv.kho opens $k" 200 "$(status nv.kho GET "/hoi-dap/nut/$(jq -rn --arg k "$k" '$k|@uri')")"
done
hd_sim=$(call tp.mkt GET "/tasks/$ekg_task/tuong-tu")
check "hoi-dap: similar requests answer, semantic or off" true "$(echo "$hd_sim" | jq '.search == "semantic" or .search == "off"')"
if [ -n "${EMBED_MODEL:-}" ]; then
  # The index fills after a sync; wait for it (up to 180 s) and look at the first 5 expense tasks.
  hd_found=false
  for _ in $(seq 36); do
    for id in $(call tp.mkt GET /tasks | jq -r '[.[] | select(.impactLevel != null)][:5][].id'); do
      [ "$(call tp.mkt GET "/tasks/$id/tuong-tu" | jq '.search == "semantic" and (.items | length) > 0')" = true ] && hd_found=true
    done
    [ "$hd_found" = true ] && break; sleep 5
  done
  check "hoi-dap: similar requests are found by meaning" true "$hd_found"
fi
check "batch: bulk approval leaves a Cao request" 0 "$(call tp.mkt POST /tasks/batch "$(jq -nc --arg id "$ekg_task" '{ids:[$id], values:{decision:"duyet"}}')" | jq '.done | length')"
call tp.mkt POST "/tasks/$ekg_task" '{"values":{"decision":"tu-choi","comment":"e2e: kiểm tra tác động"}}' >/dev/null
check "impact: rejected, Marketing's budget is untouched" 90000000 "$(sql "SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi = 'mkt'")"

# Decision black box: the rejection above was sealed with what the head of Marketing saw. (The staged request is rejected, not
# approved: an approval would issue a slip and spend Marketing's budget, which the demo script counts on.) The head and the
# director read it, a Kho employee does not, and the check is all true; the sender's timeline says it was sealed without a body.
hd_all=$(call tp.mkt GET /hop-den)
hd_item=$(echo "$hd_all" | jq -c --arg t "$ekg_title" '[.items[] | select(.title==$t)][0] // empty')
check "hop-den: the head of Marketing lists the sealed rejection" tu-choi "$(echo "$hd_item" | jq -r '.decision // empty')"
check "hop-den: the director lists it too" true "$(call giamdoc GET /hop-den | jq --arg t "$ekg_title" '[.items[] | select(.title==$t)] | length == 1')"
check "hop-den: a Kho employee lists nothing of it" 0 "$(call nv.kho GET /hop-den | jq --arg t "$ekg_title" '[.items[] | select(.title==$t)] | length')"
hd_seq=$(echo "$hd_item" | jq -r '.seq // empty'); hd_pid=$(echo "$hd_item" | jq -r '.processInstanceId // empty')
rec=$(call tp.mkt GET "/hop-den/${hd_seq:-0}")
check "hop-den: the record's check is all true" true "$(echo "$rec" | jq '.check.bamKhop and .check.soKhop and .check.chuoiKhop')"
check "hop-den: the record shows the level the head saw" cao "$(echo "$rec" | jq -r '.body.impact.level // empty')"
check "hop-den: a Kho employee gets 404 for the record" 404 "$(status nv.kho GET "/hop-den/${hd_seq:-0}")"
check "hop-den: the sender's timeline says it was sealed" true "$(call nv.mkt GET "/requests/${hd_pid:-x}/timeline" | jq '(.seals[0].ok // false) and (.seals[0] | has("body") | not)')"
check "hop-den: a bad date is 400" 400 "$(status giamdoc GET '/theo-ngay?ngay=2026-02-30')"
# Time travel: at a date 150 days back, Marketing's approved total is the old ledger's approved rows of that year up to the date
# plus the live approvals decided by then (read as the database owner, as the checks above do).
tn_day=$(TZ=Asia/Ho_Chi_Minh date -d '150 days ago' +%F)
tn_year=${tn_day%%-*}
tn_expect=$(sql "SELECT (SELECT coalesce(sum(so_tien), 0) FROM api.tc_so_chi_cu WHERE don_vi = 'mkt' AND ket_qua = 'duyet' AND ngay >= '$tn_year-01-01' AND ngay <= '$tn_day')
  + (SELECT coalesce(sum((props ->> 'amount')::numeric), 0) FROM ekg.node WHERE kind = 'Request' AND valid_to IS NULL AND source ->> 'kind' = 'flowable'
     AND props ->> 'unit' = 'mkt' AND props ->> 'status' = 'approved' AND left(props ->> 'decidedAt', 10) BETWEEN '$tn_year-01-01' AND '$tn_day')")
tn=$(call giamdoc GET "/theo-ngay?ngay=$tn_day")
check "theo-ngay: Marketing approved at $tn_day equals the ledger plus live approvals" "$tn_expect" "$(echo "$tn" | jq '[.ngay.don_vi[] | select(.unit=="mkt")][0].da_duyet')"
check "theo-ngay: today is paired" "$(TZ=Asia/Ho_Chi_Minh date +%F)" "$(echo "$tn" | jq -r '.homNay.ngay')"
check "theo-ngay: a Kho employee is refused" 403 "$(status nv.kho GET "/theo-ngay?ngay=$tn_day")"

# Lineage of the overview figures: the director's explanation of each card is the card's own number, the quota's slips and
# old-ledger rows add up to Marketing's used amount, and a staff member's request lineage links only to their own requests.
ov=$(call giamdoc GET "/overview?days=30")
for id in $(echo "$ov" | jq -r '.cards[].id'); do
  check "nguon-goc: the lineage of card $id equals the card" "$(echo "$ov" | jq --arg id "$id" '.cards[] | select(.id==$id) | .value')" \
    "$(call giamdoc GET "/overview/nguon-goc?days=30&so=$id" | jq .value)"
done
check "nguon-goc: Marketing's quota lineage sums to the used amount" true "$(call giamdoc GET "/overview/nguon-goc?days=30&so=quota.used&donVi=mkt" | jq '.check.matches')"
nv_fin=$(call nv.mkt GET "/overview/nguon-goc?days=30&so=finished")
check "nguon-goc: a staff member's finished lineage lists requests" true "$(echo "$nv_fin" | jq '(.items | length) > 0')"
check "nguon-goc: every item links to #/de-nghi/" true "$(echo "$nv_fin" | jq '[.items[] | select((.href // "") | startswith("#/de-nghi/") | not)] | length == 0')"
check "nguon-goc: a staff member has no quota lineage" 404 "$(status nv.mkt GET "/overview/nguon-goc?days=30&so=quota.used&donVi=mkt")"

# --- Quy chế (spec 4): the seeded regulation lists its two unenforced Điều; v2 is registered as qt.quytrinh, who manages the three
# expense processes through the role qt-tai-chinh (spec 5), and the comparison shows Điều 4 changed with mua-sam affected.
# Re-runnable: the second registration of the same text says moi=false; version 1 is read by number, so a run after another still sees the seed.
for u in qt.quytrinh giamdoc nv.mkt; do tokens[$u]=$(token "$u"); done
QC=/quy-che/quy-che-chi-tieu
check "quy-che: the seeded regulation is listed" quy-che-chi-tieu "$(call qt.quytrinh GET /quy-che | jq -r '.items[] | select(.ma=="quy-che-chi-tieu") | .ma')"
qc1=$(call qt.quytrinh GET "$QC?phienBan=1")
check "quy-che: version 1 has six Điều" 6 "$(echo "$qc1" | jq '.dieu | length')"
check "quy-che: Điều 1 and Điều 5 are unenforced" "Điều 1,Điều 5" "$(echo "$qc1" | jq -r '.chuaThucThi | sort | join(",")')"
check "quy-che: the seeded links are all in order" 8 "$(echo "$qc1" | jq '[.dieu[].lienKet[] | select(.trangThai=="dong-y" and .tinhTrang=="ok")] | length')"
qc_body=$(jq -nc --rawfile t app/data/doanh-nghiep/quy-che-chi-tieu-v2.txt '{ten:"Quy chế chi tiêu nội bộ", ma:"quy-che-chi-tieu", text:$t}')
qc_v2=$(call qt.quytrinh POST /quy-che "$qc_body")
check "quy-che: registering v2 gives version 2" 2 "$(echo "$qc_v2" | jq .phienBan)"
check "quy-che: registering the same text again is not new" false "$(call qt.quytrinh POST /quy-che "$qc_body" | jq .moi)"
qc_cmp=$(call qt.quytrinh GET "$QC/so-sanh?tu=1")
check "quy-che: Điều 4 is changed" doi "$(echo "$qc_cmp" | jq -r '.dieu[] | select(.ref=="Điều 4") | .status')"
check "quy-che: Điều 7 is added" them "$(echo "$qc_cmp" | jq -r '.dieu[] | select(.ref=="Điều 7") | .status')"
check "quy-che: mua-sam is affected by Điều 4" true "$(echo "$qc_cmp" | jq '[.dieu[] | select(.ref=="Điều 4") | .anhHuong[].key] | index("mua-sam") != null')"
check "quy-che: Điều 4's links now ask for a second look" true "$(call qt.quytrinh GET "$QC" | jq '[.dieu[] | select(.ref=="Điều 4") | .lienKet[].tinhTrang] | all(. == "xem-lai")')"
call qt.hethong POST /admin/ekg/sync '{}' >/dev/null
qc_edges=$(sql "SELECT count(*) FROM ekg.edge WHERE src = 'Clause:quy-che-chi-tieu:Điều 4' AND kind = 'enforcedBy' AND valid_to IS NULL AND dst LIKE 'Rule:%'")
check "quy-che: the graph has Điều 4 enforced by a rule" true "$([ "$qc_edges" -ge 1 ] && echo true || echo false)"
check "quy-che: a leader reads but cannot register" 403 "$(status giamdoc POST /quy-che "$qc_body")"
check "quy-che: the leader reads the list" 200 "$(status giamdoc GET /quy-che)"
check "quy-che: a staff member is refused the page routes" 403 "$(status nv.mkt GET /quy-che)"
check "quy-che: a staff member cannot read one regulation" 403 "$(status nv.mkt GET "$QC")"
# --- Bài học (spec 5): the process administrator (qt.quytrinh, who manages the three expense processes through the role
# qt-tai-chinh) sees the lessons of Mua sắm: "Thiếu báo giá" without a proposal and the planted equipment lesson with one.
# Hiding a lesson removes its warning for a requester; applying the proposal goes through the canvas routes and then
# POST /bai-hoc/luat. Re-runnable: a second run finds the rule applied (no proposal any more) and deploys nothing.
tokens[qt.quytrinh]=$(token qt.quytrinh); tokens[nv.mkt]=$(token nv.mkt)
check "bai-hoc: a staff member cannot open the lessons" 403 "$(status nv.mkt GET /bai-hoc)"
bh=$(call qt.quytrinh GET "/bai-hoc?quyTrinh=mua-sam")
check "bai-hoc: the administrator manages Mua sắm" mua-sam "$(echo "$bh" | jq -r '.quyTrinh // empty')"
check "bai-hoc: Mua sắm has a reasons table and the category and amount fields" true "$(echo "$bh" | jq '.reasonsTable and .fields != null')"
check "bai-hoc: \"Thiếu báo giá\" is a lesson without a proposal" true "$(echo "$bh" | jq '[.items[] | select(.text=="Thiếu báo giá")] | (length == 1) and (.[0].proposal == null)')"
planted=$(echo "$bh" | jq -c '[.items[] | select(.text | startswith("Thiết bị"))][0] // empty')
check "bai-hoc: the planted equipment lesson is listed" true "$([ -n "$planted" ] && echo true)"
pl_text=$(echo "$planted" | jq -r .text); pl_khoa=$(echo "$planted" | jq -r .ma)
warned() { call nv.mkt GET "/bai-hoc/canh-bao?processId=$ms_def" | jq --arg t "$pl_text" '[.items[] | select(.text==$t)] | length'; }
check "bai-hoc: a requester is warned of it" 1 "$(warned)"
check "bai-hoc: a warning carries no request, unit or amount" false "$(call nv.mkt GET "/bai-hoc/canh-bao?processId=$ms_def" | jq '.items | tostring | test("\"(key|unit|amount|units|requests)\"")')"
call qt.quytrinh POST /bai-hoc/an "$(jq -nc --arg k "$pl_khoa" '{quyTrinh:"mua-sam", ma:$k, an:true}')" >/dev/null
check "bai-hoc: hidden, the warning is gone" 0 "$(warned)"
call qt.quytrinh POST /bai-hoc/an "$(jq -nc --arg k "$pl_khoa" '{quyTrinh:"mua-sam", ma:$k, an:false}')" >/dev/null
check "bai-hoc: shown again, the warning is back" 1 "$(warned)"
check "bai-hoc: an unknown lesson is 404" 404 "$(status qt.quytrinh POST /bai-hoc/an '{"quyTrinh":"mua-sam","ma":"khong co bai hoc nay","an":true}')"
v0=$(call qt.quytrinh GET /admin/canvas/process/mua-sam | jq '.version')
proposal=$(echo "$planted" | jq -c '.proposal // empty')
if [ -n "$proposal" ]; then
  check "bai-hoc: the proposal is for equipment from 21 000 000 đ" "thiet-bi 21000000" "$(echo "$proposal" | jq -r '"\(.category.id) \(.amount.min)"')"
  canvas=$(call qt.quytrinh GET /admin/canvas/process/mua-sam)
  # rule.js is the lessons page's own pure function: the same row the dialog adds.
  patched=$(jq -nc --argjson c "$canvas" --argjson p "$proposal" '{graph:$c.graph, p:$p}' | node --input-type=module -e '
    import { readFileSync } from "node:fs"
    import { addReasonRow, fieldNames } from "./app/web/src/features/bai-hoc/rule.js"
    const { graph, p } = JSON.parse(readFileSync(0, "utf8"))
    const r = addReasonRow(graph, { categoryField: p.category.field, category: p.category.id, amountField: p.amount.field, min: p.amount.min, text: p.text, labels: fieldNames(graph) })
    process.stdout.write(JSON.stringify(r))')
  check "bai-hoc: the row is added to the reasons table" true "$(echo "$patched" | jq 'has("graph")')"
  body=$(echo "$patched" | jq -c --argjson b "$v0" '{graph: .graph, baseVersion: $b}')
  check "bai-hoc: the canvas check has no error" 0 "$(call qt.quytrinh POST /admin/canvas/check "$body" | jq '[.findings[]? | select(.severity=="error")] | length')"
  v1=$(call qt.quytrinh POST /admin/canvas/deploy "$body" | jq '.version // empty')
  check "bai-hoc: the deploy makes a new version" "$((v0 + 1))" "${v1:-none}"
  luat=$(jq -nc --arg k "$pl_khoa" --argjson v "${v1:-0}" --argjson p "$proposal" '{quyTrinh:"mua-sam", ma:$k, version:$v, text:$p.text, category:$p.category.id, min:$p.amount.min}')
  check "bai-hoc: a wrong version is 409" 409 "$(status qt.quytrinh POST /bai-hoc/luat "$(echo "$luat" | jq -c '.version = 0')")"
  check "bai-hoc: the rule is recorded" "$v1" "$(call qt.quytrinh POST /bai-hoc/luat "$luat" | jq '.item.rule.version')"
else
  echo "skip bai-hoc: the rule was applied by an earlier run, nothing to deploy"
fi
check "bai-hoc: the lesson shows the rule as applied" true "$(call qt.quytrinh GET "/bai-hoc?quyTrinh=mua-sam" | jq --arg k "$pl_khoa" '[.items[] | select(.ma==$k)][0] | (.rule != null) and (.proposal == null)')"
check "bai-hoc: the version moved once on a first run and not on a re-run" "${v1:-$v0}" "$(call qt.quytrinh GET /admin/canvas/process/mua-sam | jq '.version')"
ms_def=$(call nv.mkt GET /processes | jq -r '.[] | select(.key=="mua-sam") | .id')
pre=$(call nv.mkt POST /agent/preflight "$(jq -nc --arg p "$ms_def" '{processId:$p, values:{title:"Mua máy in màu (e2e bài học)", loaiChi:"thiet-bi", soTien:25000000, mstNcc:"9900100001"}}')")
check "bai-hoc: preflight of equipment above the minimum lists the new reason" true "$(echo "$pre" | jq --arg t "$pl_text" '[.rule.reasons[]? | select(. == $t)] | length > 0')"

# --- Thử vắng mặt (spec 8): the leader sees who holds each review role; trying the head of Marketing away for 5 days stalls a
# request of its own (made here and rejected at the end, so re-running finds the same state); the roles that may not use it get 403.
for u in nv.mkt tp.mkt giamdoc nv.kho qt.hethong; do tokens[$u]=$(token "$u"); done
vm_title="Chạy quảng cáo quý IV (e2e vang-mat $(date +%s))"
call nv.mkt POST /requests "$(jq -nc --arg p "$ms_def" --arg t "$vm_title" \
  '{processId:$p, values:{title:$t, loaiChi:"phan-mem", soTien:45000000, mstNcc:"9900100001", note:"Kiểm tra thử vắng mặt"}}')" >/dev/null
vm_task=$(wait_task tp.mkt "$vm_title")
check "vang-mat: the request reaches the head of Marketing" true "$([ -n "$vm_task" ] && echo true)"
vm=$(call giamdoc GET /vang-mat)
check "vang-mat: tp-kd, tp-ns and tp-mh have no holder" 3 "$(echo "$vm" | jq '[.vaiTro[] | select(.muc=="khong-ai" and (.ma=="tp-kd" or .ma=="tp-ns" or .ma=="tp-mh"))] | length')"
check "vang-mat: the director and the head of Marketing hold a role alone" 2 "$(echo "$vm" | jq '[.vaiTro[] | select(.muc=="mot-nguoi" and (.ma=="ban-giam-doc" or .ma=="tp-mkt"))] | length')"
vt=$(call giamdoc GET "/vang-mat/thu?nguoi=tp.mkt&soNgay=5")
check "vang-mat: tp.mkt away stalls the request" "Chỉ Hoàng Thu Hà giữ vai trò Trưởng phòng Marketing" "$(echo "$vt" | jq -r --arg t "$vm_title" '[.tac[] | select(.title==$t)][0].lyDo // empty')"
check "vang-mat: the director away has a forecast" true "$(call giamdoc GET "/vang-mat/thu?nguoi=giamdoc&soNgay=5" | jq '.duBao[0].duKien >= 0 and (.duBao[0].motMinh | length) > 0')"
check "vang-mat: a bad day count is 400" 400 "$(status giamdoc GET '/vang-mat/thu?nguoi=tp.mkt&soNgay=0')"
check "vang-mat: an unknown person is 400" 400 "$(status giamdoc GET '/vang-mat/thu?nguoi=khong.co&soNgay=5')"
check "vang-mat: an employee gets 403" 403 "$(status nv.kho GET /vang-mat)"
check "vang-mat: an employee gets 403 on the trial too" 403 "$(status nv.kho GET '/vang-mat/thu?nguoi=tp.mkt&soNgay=5')"
check "vang-mat: the system administrator gets 403" 403 "$(status qt.hethong GET /vang-mat)"
call tp.mkt POST "/tasks/$vm_task" '{"values":{"decision":"tu-choi","comment":"e2e: kiểm tra thử vắng mặt"}}' >/dev/null

# --- Tác động thay đổi (spec 6): qt.quytrinh edits r4 of Mua sắm's cấp duyệt table (the department head's threshold row, "Vượt
# ngưỡng Trưởng phòng được duyệt") on a copy of the canvas graph and posts it as a draft (nothing is deployed): one row changes,
# the Điều 3 link on r4 turns from ok to xem-lai (Điều 3 is the same text in both regulation versions, unlike Điều 4), and the
# open request below is counted with its unit. The demo's "Bổ sung" round is made here: nv.mkt sends a request, tp.mkt asks for a
# supplement, nv.mkt answers, so it waits at the head again and the loop shows in the paths of the deployed version. The request
# is rejected at the end, so a run leaves nothing open. Flowable's history level is the default (audit): nothing in
# docker-compose.yml sets it, and the activity rows below prove it.
for u in qt.quytrinh giamdoc nv.mkt tp.mkt; do tokens[$u]=$(token "$u"); done
td_title="Mua văn phòng phẩm Marketing (e2e thay-doi $run)"
td_vals=$(jq -nc --arg t "$td_title" '{title:$t, loaiChi:"van-phong-pham", soTien:2000000, mstNcc:"9900100001", note:"Kiểm thử e2e"}')
ms_def=$(call nv.mkt GET /processes | jq -r '.[] | select(.key=="mua-sam") | .id')
td_pi=$(call nv.mkt POST /requests "$(jq -nc --arg p "$ms_def" --argjson v "$td_vals" '{processId:$p, values:$v}')" | jq -r .process_instance_id)
td_t1=$(wait_task tp.mkt "$td_title")
check "thay-doi: the request reaches the head of Marketing" true "$([ -n "$td_t1" ] && echo true)"
check "thay-doi: the head asks for a supplement" 200 "$(status tp.mkt POST "/tasks/$td_t1" '{"values":{"decision":"bo-sung","comment":"e2e: bổ sung"}}')"
td_sup=
for _ in $(seq 40); do
  td_sup=$(call nv.mkt GET /requests | jq -r --arg pi "$td_pi" '[.[] | select(.process_instance_id==$pi)][0].taskId // empty')
  [ -n "$td_sup" ] && break; sleep 3
done
check "thay-doi: the requester gets the supplement step" true "$([ -n "$td_sup" ] && echo true)"
check "thay-doi: the requester resubmits" 200 "$(status nv.mkt POST "/tasks/$td_sup" "$(jq -nc --argjson v "$td_vals" '{values: ($v + {note:"e2e: đã bổ sung"})}')")"
td_t2=
for _ in $(seq 40); do
  td_t2=$(call tp.mkt GET /tasks | jq -r --arg t "$td_title" --arg old "$td_t1" '[.[] | select(.title==$t and .id != $old)][0].id // empty')
  [ -n "$td_t2" ] && break; sleep 3
done
check "thay-doi: it waits at the head again" true "$([ -n "$td_t2" ] && echo true)"
check "thay-doi: Flowable keeps activity history (default audit level)" true "$([ "$(docker compose exec -T postgres psql -U postgres -d flowable -Atc "SELECT count(*) FROM act_hi_actinst WHERE proc_inst_id_='$td_pi'" | tr -d '\r')" -ge 3 ] && echo true)"
TD=/thay-doi
check "thay-doi: a staff member is refused the list" 403 "$(status nv.mkt GET "$TD")"
check "thay-doi: a leader reads the list" 200 "$(status giamdoc GET "$TD")"
check "thay-doi: the administrator lists the three expense processes" true "$(call qt.quytrinh GET "$TD" | jq '[.processes[].key] | (index("mua-sam") != null) and (index("tam-ung") != null) and (index("thanh-toan") != null)')"
check "thay-doi: an unknown process is 404" 404 "$(status qt.quytrinh GET "$TD/khong-co")"
check "thay-doi: an unknown version is 404" 404 "$(status qt.quytrinh GET "$TD/mua-sam/duong-di?phienBan=999999")"
check "thay-doi: a bad version is 400" 400 "$(status qt.quytrinh GET "$TD/mua-sam/duong-di?phienBan=abc")"
td_canvas=$(call qt.quytrinh GET /admin/canvas/process/mua-sam)
td_base=$(echo "$td_canvas" | jq '.version')
td_body=$(echo "$td_canvas" | jq -c '{graph: (.graph | (.tables[] | select(.key=="muaSam_capDuyet") | .rows[] | select(.id=="r4") | .cells) |= map(if . == "== true" then "== false" else . end)), baseVersion: .version}')
td=$(call qt.quytrinh POST "$TD/mua-sam/nhap" "$td_body")
check "thay-doi: the draft is compared with the latest version" "$td_base" "$(echo "$td" | jq '.truoc.phienBan')"
check "thay-doi: the draft is the canvas draft and is not stale" "nhap false" "$(echo "$td" | jq -r '"\(.sau.loai) \(.sau.cu)"')"
check "thay-doi: one table changed, in place" "muaSam_capDuyet doi" "$(echo "$td" | jq -r '.luat | map(select(.key=="muaSam_capDuyet")) | "\(.[0].key) \(.[0].trangThai)"')"
check "thay-doi: only the head row changed" "luat:mua-sam:muaSam_capDuyet#r4" "$(echo "$td" | jq -r '[.luat[].dong[] | select(.trangThai != "giu") | (.sau // .truoc).id] | unique | join(",")')"
check "thay-doi: no step changed" 0 "$(echo "$td" | jq '[.buoc[] | select(.trangThai != "giu")] | length')"
check "thay-doi: the Điều 3 link on r4 was ok and now needs a second look" "ok xem-lai" "$(echo "$td" | jq -r '[.quyChe.lienKet[] | select(.ref=="Điều 3" and .loai=="luat" and (.dich | endswith("#r4")))][0] | "\(.truoc) \(.sau)"')"
check "thay-doi: the open request is counted, the counts add up" true "$(echo "$td" | jq '(.dangChay.tong >= 1) and (([.dangChay.theoPhienBan[].so] | add // 0) == .dangChay.tong)')"
check "thay-doi: it is counted on the deployed version" true "$(echo "$td" | jq --argjson v "$td_base" '[.dangChay.theoPhienBan[] | select(.phienBan == $v and .so >= 1)] | length == 1')"
check "thay-doi: its unit (Marketing) is listed" true "$(echo "$td" | jq '[.donVi[] | select(.ma == "mkt" and .so >= 1)] | length == 1')"
check "thay-doi: a leader cannot post a draft" "Chỉ quản trị quy trình được dùng chức năng này" "$(call giamdoc POST "$TD/mua-sam/nhap" "$td_body" | jq -r .message)"
check "thay-doi: a bad draft is 400" 400 "$(status qt.quytrinh POST "$TD/mua-sam/nhap" '{"graph":{"nope":true},"baseVersion":1}')"
check "thay-doi: a draft without a base version is 400" 400 "$(status qt.quytrinh POST "$TD/mua-sam/nhap" "$(echo "$td_body" | jq -c 'del(.baseVersion)')")"
# The Bài học section above always deploys a second version of Mua sắm (or an earlier run did).
check "thay-doi: there are at least two versions" true "$([ "$td_base" -ge 2 ] && echo true)"
check "thay-doi: two versions are compared" 200 "$(status qt.quytrinh GET "$TD/mua-sam?tu=1&den=$td_base")"
tdp=$(call qt.quytrinh GET "$TD/mua-sam/duong-di?phienBan=$td_base")
check "thay-doi: the deployed version has requests with history" true "$(echo "$tdp" | jq '.soHoSo >= 1')"
check "thay-doi: the Bổ sung loop is in the paths (head to supplement and back)" true "$(echo "$tdp" | jq '([.canh[] | select(.tu=="tpReview" and .den=="supplement" and .so >= 1 and .thietKe)] | length >= 1) and ([.canh[] | select(.tu=="supplement" and .den=="tpReview" and .so >= 1)] | length >= 1)')"
check "thay-doi: the head step is listed as repeated" true "$(echo "$tdp" | jq '[.lapLai[] | select(.buoc=="tpReview" and .soHoSo >= 1)] | length >= 1')"
check "thay-doi: the transitions taken start from the start event" true "$(echo "$tdp" | jq '[.canh[] | select(.tu=="bat-dau")] | length >= 1')"
check "thay-doi: a taken transition says whether it was designed" true "$(echo "$tdp" | jq '.canh | length >= 1 and all(.[]; .thietKe | type == "boolean")')"
check "thay-doi: a step has an average time" true "$(echo "$tdp" | jq '[.thoiGian[] | select(.so >= 1 and (.gioTrungBinh | type == "number"))] | length >= 1')"
check "thay-doi: a leader reads the paths" 200 "$(status giamdoc GET "$TD/mua-sam/duong-di")"
check "thay-doi: the head rejects the request, nothing is left open" 200 "$(status tp.mkt POST "/tasks/$td_t2" '{"values":{"decision":"tu-choi","comment":"e2e: dọn dẹp"}}')"

# --- Bản sao số (spec 10): the leaders read the twin, the process administrator sees no budget, staff are refused, the export holds
# no username, and the live stream stays open through APISIX for 75 s while a request is sent and decided. Re-runnable: tokens are
# fresh, the request it starts is rejected at the end (no budget spent), the stream file is a temp file.
for u in giamdoc qt.quytrinh nv.mkt tp.mkt; do tokens[$u]=$(token "$u"); done
BS=/ban-sao
bs_khung=$(call giamdoc GET "$BS/khung")
check "ban-sao: the director's skeleton has at most 150 nodes" true "$(echo "$bs_khung" | jq '(.nodes | length) <= 150')"
check "ban-sao: it holds the Marketing unit and the Mua sắm process" 2 "$(echo "$bs_khung" | jq '[.nodes[] | select(.key=="Unit:mkt" or .key=="Process:mua-sam")] | length')"
check "ban-sao: the director sees a Budget" true "$(echo "$bs_khung" | jq '[.nodes[] | select(.kind=="Budget")] | length > 0')"
check "ban-sao: the process administrator sees no Budget" 0 "$(call qt.quytrinh GET "$BS/khung" | jq '[.nodes[] | select(.kind=="Budget")] | length')"
check "ban-sao: search finds the Marketing unit" true "$(call giamdoc GET "$BS/tim?q=marketing" | jq '[.items[].key] | index("Unit:mkt") != null')"
check "ban-sao: the Marketing unit has links" true "$(call giamdoc GET "$BS/nut?key=Unit:mkt" | jq '(.links | length) > 0')"
check "ban-sao: an unknown key is 404" 404 "$(status giamdoc GET "$BS/nut?key=Unit:khong-co")"
bs_ld=$(call giamdoc GET "$BS/xuat?dang=jsonld")
check "ban-sao: JSON-LD names ORG and PROV-O" true "$(echo "$bs_ld" | jq '(.["@context"].org != null) and (.["@context"].prov != null)')"
check "ban-sao: JSON-LD leaves out usernames" false "$(echo "$bs_ld" | jq 'tostring | test("username|nv\\.mkt")')"
check "ban-sao: NGSI-LD has entities, each with a urn:ngsi-ld: id and a type" true "$(call giamdoc GET "$BS/xuat?dang=ngsi" | jq 'length > 0 and all(.[]; (.id | startswith("urn:ngsi-ld:")) and (.type | type == "string"))')"
for r in khung tim nut xuat truc-tiep; do
  check "ban-sao: an employee is refused $r" 403 "$(status nv.mkt GET "$BS/$r?q=marketing&key=Unit:mkt&dang=jsonld")"
done
# Live stream through the gateway. curl -N reads for 75 s (rc 28 = it was still open at the time limit); in the meantime Marketing's
# employee sends a small Mua sắm request and the head of Marketing rejects it.
bs_out=$(mktemp)
bs_title="Mua văn phòng phẩm (e2e bản sao $(date +%s))"
start=$(date +%s)
bs_rc=0
curl -sN --max-time 75 -H "Authorization: Bearer ${tokens[giamdoc]}" "$PUB/api/ban-sao/truc-tiep" >"$bs_out" &
bs_pid=$!
sleep 3
call nv.mkt POST /requests "$(jq -nc --arg p "$ms_def" --arg t "$bs_title" '{processId:$p, values:{title:$t, loaiChi:"van-phong-pham", soTien:500000, mstNcc:"9900100002", note:"e2e bản sao số"}}')" >/dev/null
bs_task=$(wait_task tp.mkt "$bs_title" 20)
check "ban-sao: the head of Marketing gets the request" true "$([ -n "$bs_task" ] && echo true)"
# The decision has to land inside the 75 s of the stream (wait_task here tries 20 times, under 60 s; on a slow stack the stream checks below fail first).
check "ban-sao: the head of Marketing rejects it" 200 "$(status tp.mkt POST "/tasks/${bs_task:-none}" '{"values":{"decision":"tu-choi","comment":"e2e: kiểm tra màn hình trực tiếp"}}')"
wait "$bs_pid" || bs_rc=$?
check "ban-sao: the stream stayed open for 75 s" "28 75" "$bs_rc $([ $(( $(date +%s) - start )) -ge 74 ] && echo 75 || echo short)"
check "ban-sao: stream starts with chao" 1 "$(grep -c '^event: chao' "$bs_out")"
check "ban-sao: stream has at least 4 pings" true "$([ "$(grep -c '^: ping' "$bs_out")" -ge 4 ] && echo true || echo false)"
check "ban-sao: stream carries the sent request" true "$(grep -A1 '^event: gui' "$bs_out" | grep -q '"quyTrinh":"mua-sam"' && echo true || echo false)"
check "ban-sao: stream carries the decision" true "$(grep -q '^event: quyet-dinh' "$bs_out" && echo true || echo false)"
rm -f "$bs_out"

# Clean-up: unregistering removes Kho's source, its links and proposals and closes their open tasks, so the next run
# registers it again from the start.
tokens[qt.hethong]=$(token qt.hethong)
check "registration: unregistering Kho's source" 200 "$(status qt.hethong DELETE /admin/lien-thong/nguon/kho_tai_san)"
call qt.hethong POST /admin/ekg/sync '{}' >/dev/null

exit $fail
