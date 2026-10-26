#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# End-to-end check of the demo flow through the app API (Tier 2 -> gateway -> Tier 1):
# AI draft, submit, AI review step, approvals, and the access rules that must hold.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

APP=http://localhost:8000/api
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (expected $2, got $3)"; fail=1; fi; }
token() {
  curl -sf http://localhost:8080/realms/dxos/protocol/openid-connect/token -d grant_type=password \
    -d client_id=dxos-web -d "username=$1" --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token
}
call() { # user method path [json]
  local t=${tokens[$1]}
  curl -s -X "$2" -H "Authorization: Bearer $t" -H 'Content-Type: application/json' ${4:+-d "$4"} "$APP$3"
}
status() { curl -s -o /dev/null -w '%{http_code}' -X "$2" -H "Authorization: Bearer ${tokens[$1]}" \
  -H 'Content-Type: application/json' ${4:+-d "$4"} "$APP$3"; }

declare -A tokens
for u in nhanvien1 nhanvien2 truongphong ketoan; do tokens[$u]=$(token "$u"); done
tokens[sv1]=$(token 2280600001)

for _ in $(seq 60); do [ "$(status nhanvien1 GET /processes)" = 200 ] && break; sleep 3; done
pid_def=$(call nhanvien1 GET /processes | jq -r '.[] | select(.key=="de-nghi-mua-sam") | .id')
check "process catalog lists de-nghi-mua-sam" true "$([ -n "$pid_def" ] && echo true)"
check "app API needs a login" 401 "$(curl -s -o /dev/null -w '%{http_code}' "$APP/processes")"

draft=$(call nhanvien1 POST /agent/draft "$(jq -nc --arg p "$pid_def" \
  '{processId:$p, text:"Cần mua 2 laptop Dell, 25 triệu mỗi cái, cho dự án X để thay máy hỏng"}')")
echo "     AI draft: $draft"
check "AI draft: quantity" 2 "$(jq -r .quantity <<<"$draft")"
check "AI draft: unit price" 25000000 "$(jq -r .unitPrice <<<"$draft")"

check "invalid number is rejected" 400 "$(status nhanvien1 POST /requests "$(jq -nc --arg p "$pid_def" \
  '{processId:$p, values:{title:"x", project:"X", quantity:"hai", unitPrice:1}}')")"

created=$(call nhanvien1 POST /requests "$(jq -nc --arg p "$pid_def" --argjson v "$draft" \
  '{processId:$p, values:($v + {project:"X"})}')")
pi=$(jq -r .process_instance_id <<<"$created")
check "request created" true "$([ "$pi" != null ] && [ -n "$pi" ] && echo true)"

verdict=null
for _ in $(seq 40); do
  verdict=$(call nhanvien1 GET /requests | jq -r --arg pi "$pi" '.[] | select(.process_instance_id==$pi) | .aiVerdict')
  [ "$verdict" != null ] && break; sleep 3
done
echo "     AI review: $(call nhanvien1 GET /requests | jq -r --arg pi "$pi" '.[] | select(.process_instance_id==$pi) | .aiReview')"
check "AI review flags the over-budget request" can-luu-y "$verdict"

within=$(call nhanvien1 POST /requests "$(jq -nc --arg p "$pid_def" \
  '{processId:$p, values:{title:"3 màn hình LG 27 inch", project:"Y", quantity:3, unitPrice:6000000}}')" | jq -r .process_instance_id)
verdict_y=null
for _ in $(seq 40); do
  verdict_y=$(call nhanvien1 GET /requests | jq -r --arg pi "$within" '.[] | select(.process_instance_id==$pi) | .aiVerdict')
  [ "$verdict_y" != null ] && break; sleep 3
done
echo "     AI review: $(call nhanvien1 GET /requests | jq -r --arg pi "$within" '.[] | select(.process_instance_id==$pi) | .aiReview')"
check "AI review accepts the within-budget request" hop-le "$verdict_y"

check "student does not see the purchase process" 0 "$(call sv1 GET /processes | jq '[.[] | select(.key=="de-nghi-mua-sam")] | length')"
check "student cannot start a hidden process" 403 "$(status sv1 POST /requests "$(jq -nc --arg p "$pid_def" '{processId:$p, values:{}}')")"

check "another employee cannot see the request (RLS)" 0 \
  "$(call nhanvien2 GET /requests | jq --arg pi "$pi" '[.[] | select(.process_instance_id==$pi)] | length')"

task_tp=$(call truongphong GET /tasks | jq -r --arg t "$(jq -r .title <<<"$created")" '[.[] | select(.title==$t)][0].id')
check "head of dept gets the task" true "$([ "$task_tp" != null ] && echo true)"
check "employee cannot open the head's task" 403 "$(status nhanvien1 GET "/tasks/$task_tp")"
check "employee cannot decide the head's task" 403 "$(status nhanvien1 POST "/tasks/$task_tp" '{"values":{"decision":"duyet"}}')"
check "unknown decision is rejected" 400 "$(status truongphong POST "/tasks/$task_tp" '{"values":{"decision":"ok"}}')"
check "head approves" 200 "$(status truongphong POST "/tasks/$task_tp" '{"values":{"decision":"duyet","comment":"Đồng ý"}}')"

task_kt=$(call ketoan GET /tasks | jq -r --arg t "$(jq -r .title <<<"$created")" '[.[] | select(.title==$t)][0].id')
check "accountant approves" 200 "$(status ketoan POST "/tasks/$task_kt" '{"values":{"decision":"duyet"}}')"
check "request ends approved" "Đã duyệt" \
  "$(call nhanvien1 GET /requests | jq -r --arg pi "$pi" '.[] | select(.process_instance_id==$pi) | .status')"

exit $fail
