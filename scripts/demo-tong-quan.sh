#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Demo: a month of requests for Tổng quan on the sample enterprise (DEMO_ORG=doanh-nghiep). Real requests go through the app
# API (nv.mkt, nv.kho); the unit heads approve or reject some and leave the rest waiting. Then their times are spread over
# the last 30 days in Flowable's tables, as demo-qua-han.sh does for one task, so the figures, the flow chart and the table
# have something to show. Issued slips keep their own time: the hash chain and the public QR check depend on it.
# Run once on a fresh install (scripts/reset-demo.sh): the titles carry the day, and a second run would find the first run's tasks.
#   DEMO=1 scripts/demo-tong-quan.sh
# PSQL: the psql command for Flowable (default: docker compose exec -T postgres psql -U postgres -d flowable).
set -euo pipefail
cd "$(dirname "$0")/.."
die() { echo "$*" >&2; exit 1; }
[ "${DEMO:-}" = 1 ] || die "Chỉ chạy khi DEMO=1 (kịch bản demo gửi hồ sơ và sửa thời gian của chúng trong Flowable)"
set -a; . ./.env; set +a
[ "${DEMO_ORG:-doanh-nghiep}" = doanh-nghiep ] || die "Chỉ dành cho doanh nghiệp mẫu (DEMO_ORG=doanh-nghiep)"
PUB=${PLACETFLOW_URL:-http://localhost:9080}
APP=$PUB/api
PSQL=${PSQL:-docker compose exec -T postgres psql -U postgres -d flowable}
q() { $PSQL -v ON_ERROR_STOP=1 -tAq -c "$1" </dev/null; }

token() {
  curl -sf "$PUB/auth/realms/placetflow/protocol/openid-connect/token" -d grant_type=password \
    -d client_id=placetflow-web -d "username=$1" --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token | tr -d '\r'
}
declare -A tokens
fresh() { for u in nv.mkt nv.kho tp.mkt tp.kho giamdoc; do tokens[$u]=$(token "$u"); done; }
# Bodies go on stdin: on Git Bash for Windows an argument loses its Vietnamese.
call() { curl -s -X "$2" -H "Authorization: Bearer ${tokens[$1]}" -H 'Content-Type: application/json' ${4:+--data-binary @-} "$APP$3" <<<"${4:-}"; }
fresh

declare -A def
for _ in $(seq 60); do
  for k in mua-sam tam-ung thanh-toan; do
    def[$k]=$(call nv.mkt GET /processes | jq -r --arg k "$k" '[.[]? | select(.key==$k) | .id] | last // empty' 2>/dev/null | tr -d '\r' || true)
  done
  [ -n "${def[mua-sam]}" ] && [ -n "${def[tam-ung]}" ] && [ -n "${def[thanh-toan]}" ] && break
  sleep 3
done
[ -n "${def[thanh-toan]}" ] || die "Chưa thấy ba quy trình mua-sam, tam-ung, thanh-toan; hãy chờ app khởi động xong"

values() { # process title amount -> the form values
  case "$1" in
    mua-sam) jq -nc --arg t "$2" --argjson m "$3" '{title:$t, loaiChi:"van-phong-pham", soTien:$m, mstNcc:"9900100002", note:"Dữ liệu mẫu cho Tổng quan"}' ;;
    tam-ung) jq -nc --arg t "$2" --argjson m "$3" --arg han "$(date -d '+14 days' +%F)" '{title:$t, soTien:$m, hanHoanUng:$han, note:"Dữ liệu mẫu cho Tổng quan"}' ;;
    thanh-toan) jq -nc --arg t "$2" --argjson m "$3" '{title:$t, loaiChi:"thiet-bi", soTien:$m, mstNcc:"9900100001", soHoaDon:"HD-MAU"}' ;;
  esac
}
# The task of a title, with whoever holds it: the unit head, or the director when the budget sends it up.
wait_task() { # title head -> "user id"
  for _ in $(seq 60); do
    for u in "$2" giamdoc; do
      id=$(call "$u" GET /tasks | jq -r --arg t "$1" '[.[]? | select(.title==$t)][0].id // empty' | tr -d '\r')
      [ -n "$id" ] && { echo "$u $id"; return; }
    done
    sleep 3
  done
}

# One line per request: requester | process | what | amount | duyet, tu-choi or cho | days ago | hours to decide.
# About two a day over 28 days, small amounts so no unit runs over its budget; every eighth is refused, the last few wait.
ITEMS_MKT=('mua-sam|Mua giấy in và mực' 'thanh-toan|Thanh toán in tờ rơi' 'tam-ung|Tạm ứng chi phí sự kiện' 'mua-sam|Mua phụ kiện chụp ảnh'
  'thanh-toan|Thanh toán quảng cáo mạng xã hội' 'tam-ung|Tạm ứng in băng rôn')
ITEMS_KHO=('tam-ung|Tạm ứng công tác phí kiểm kê' 'mua-sam|Mua thùng carton đóng gói' 'thanh-toan|Thanh toán sửa xe nâng'
  'mua-sam|Mua găng tay bảo hộ' 'tam-ung|Tạm ứng xăng xe giao hàng' 'thanh-toan|Thanh toán phí kiểm định cân')
PLAN=$(i=0
  for ago in $(seq 28 -1 1); do
    for k in 1 2; do
      [ $(((ago + k) % 3)) = 0 ] && continue # some days have one request
      i=$((i + 1))
      if [ $((i % 2)) = 0 ]; then who=nv.mkt; item=${ITEMS_MKT[$((i % 6))]}; else who=nv.kho; item=${ITEMS_KHO[$((i % 6))]}; fi
      decision=duyet; [ $((i % 8)) = 0 ] && decision=tu-choi; [ "$ago" -le 5 ] && [ $((i % 3)) = 0 ] && decision=cho
      day=$(date -d "-$ago days" +%d/%m 2>/dev/null || date -v "-${ago}d" +%d/%m)
      echo "$who|${item%%|*}|${item#*|} ngày $day|$((500000 + (i * 137000) % 1500000))|$decision|$ago|$((2 + (i * 7) % 40))"
    done
  done)
total=$(wc -l <<<"$PLAN")

head_of() { [ "$1" = nv.mkt ] && echo tp.mkt || echo tp.kho; }
n=0
while IFS='|' read -r who key title amount decision ago hours; do
  n=$((n + 1))
  [ $((n % 5)) = 0 ] && fresh # a token lives 300 s; the AI screening may make the waits long
  t=$title
  pi=$(call "$who" POST /requests "$(jq -nc --arg p "${def[$key]}" --argjson v "$(values "$key" "$t" "$amount")" '{processId:$p, values:$v}')" | jq -r '.process_instance_id // empty' | tr -d '\r')
  [ -n "$pi" ] || die "Không gửi được: $t"
  read -r holder task <<<"$(wait_task "$t" "$(head_of "$who")")"
  [ -n "${task:-}" ] || die "Không thấy việc duyệt của: $t"
  if [ "$decision" != cho ]; then
    call "$holder" POST "/tasks/$task" "$(jq -nc --arg d "$decision" '{values:{decision:$d, comment:(if $d == "duyet" then "Đồng ý" else "Chưa cần mua trong tháng này" end)}}')" >/dev/null
  fi
  # Moved back as a whole, then a decided request ends `hours` after it started.
  shift="interval '$ago days'"
  q "UPDATE act_hi_procinst SET start_time_ = start_time_ - $shift, end_time_ = end_time_ - $shift WHERE proc_inst_id_ = '$pi';
     UPDATE act_hi_actinst SET start_time_ = start_time_ - $shift, end_time_ = end_time_ - $shift WHERE proc_inst_id_ = '$pi';
     UPDATE act_hi_taskinst SET start_time_ = start_time_ - $shift, end_time_ = end_time_ - $shift, last_updated_time_ = last_updated_time_ - $shift WHERE proc_inst_id_ = '$pi';
     UPDATE act_ru_task SET create_time_ = create_time_ - $shift WHERE proc_inst_id_ = '$pi';
     UPDATE act_ru_execution SET start_time_ = start_time_ - $shift WHERE proc_inst_id_ = '$pi';"
  if [ "$decision" != cho ]; then
    for _ in $(seq 20); do [ -n "$(q "SELECT 1 FROM act_hi_procinst WHERE proc_inst_id_ = '$pi' AND end_time_ IS NOT NULL")" ] && break; sleep 2; done
    q "UPDATE act_hi_procinst SET end_time_ = start_time_ + interval '$hours hours', duration_ = $hours * 3600000 WHERE proc_inst_id_ = '$pi' AND end_time_ IS NOT NULL"
  fi
  echo "ok $n/$total $decision: $title"
done <<<"$PLAN"
echo "Xong: mở Tổng quan bằng giamdoc để xem."
