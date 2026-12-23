#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Demo: make the oldest waiting review task look N days old (default 4, over the 72-hour threshold), so the leaders'
# "Cần bạn xử lý" shows late reviews with Nhắc người duyệt and Giao người khác. Only the task's creation time changes, in
# Flowable's tables; the original is kept and put back by hoan-tac.
#   DEMO=1 scripts/demo-qua-han.sh lui [số ngày]
#   DEMO=1 scripts/demo-qua-han.sh hoan-tac
# Send one request first (for example a purchase by nv.mkt) so that a review task is waiting.
# PSQL: the psql command (default: docker compose exec -T postgres psql -U postgres -d flowable).
set -euo pipefail
cd "$(dirname "$0")/.."

PSQL=${PSQL:-docker compose exec -T postgres psql -U postgres -d flowable}
die() { echo "$*" >&2; exit 1; }
[ "${DEMO:-}" = 1 ] || die "Chỉ chạy khi DEMO=1 (kịch bản demo sửa thời gian của một việc trong Flowable)"
q() { $PSQL -v ON_ERROR_STOP=1 -tAq -c "$1" </dev/null; }

# The system process (xac-nhan-lien-thong) is not a request: its tasks never count.
case "${1:-}" in
  lui)
    days=${2:-4}
    [[ $days =~ ^[1-9][0-9]?$ ]] || die "Số ngày phải từ 1 đến 99"
    task=$(q "SELECT t.id_ FROM act_ru_task t JOIN act_re_procdef p ON p.id_ = t.proc_def_id_
              WHERE p.key_ <> 'xac-nhan-lien-thong' ORDER BY t.create_time_ LIMIT 1")
    [ -n "$task" ] || die "Chưa có việc nào đang chờ duyệt. Hãy gửi một đề nghị trước (ví dụ nv.mkt gửi đề nghị mua sắm)."
    $PSQL -v ON_ERROR_STOP=1 -q <<SQL
BEGIN;
CREATE SCHEMA IF NOT EXISTS demo_qua_han;
CREATE TABLE IF NOT EXISTS demo_qua_han.goc (task_id text PRIMARY KEY, create_time timestamp, start_time timestamp);
INSERT INTO demo_qua_han.goc
  SELECT t.id_, t.create_time_, h.start_time_ FROM act_ru_task t LEFT JOIN act_hi_taskinst h ON h.id_ = t.id_ WHERE t.id_ = '$task'
  ON CONFLICT (task_id) DO NOTHING;
UPDATE act_ru_task SET create_time_ = now() - interval '$days days' WHERE id_ = '$task';
UPDATE act_hi_taskinst SET start_time_ = now() - interval '$days days' WHERE id_ = '$task';
COMMIT;
SQL
    echo "Việc $(q "SELECT name_ FROM act_ru_task WHERE id_ = '$task'") nay đã chờ $days ngày. Hoàn tác: DEMO=1 scripts/demo-qua-han.sh hoan-tac"
    ;;
  hoan-tac)
    [ "$(q "SELECT to_regclass('demo_qua_han.goc') IS NOT NULL")" = t ] || die "Không có gì để hoàn tác."
    $PSQL -v ON_ERROR_STOP=1 -q <<'SQL'
BEGIN;
UPDATE act_ru_task t SET create_time_ = g.create_time FROM demo_qua_han.goc g WHERE t.id_ = g.task_id;
UPDATE act_hi_taskinst h SET start_time_ = g.start_time FROM demo_qua_han.goc g WHERE h.id_ = g.task_id AND g.start_time IS NOT NULL;
DROP SCHEMA demo_qua_han CASCADE;
COMMIT;
SQL
    echo "Đã đưa thời gian của các việc về như cũ."
    ;;
  *) die "Cách dùng: DEMO=1 scripts/demo-qua-han.sh lui [số ngày] | hoan-tac" ;;
esac
