#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Demo: rewrite the document ledger the way a database administrator could (delete a revocation, recompute every later
# hash), so the audience can watch the verification page catch it, then undo it.
#   DEMO=1 scripts/demo-sua-so.sh sua <document id>
#   DEMO=1 scripts/demo-sua-so.sh hoan-tac
# PSQL: the psql command (default: docker compose exec -T postgres psql -U postgres). YES=1 skips the confirmation.
set -euo pipefail
cd "$(dirname "$0")/.."

PSQL=${PSQL:-docker compose exec -T postgres psql -U postgres}
UUID_RE='^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'

die() { echo "$*" >&2; exit 1; }

[ "${DEMO:-}" = 1 ] || die "Chỉ chạy khi DEMO=1 (kịch bản demo làm hỏng sổ ghi)"

# psql reads the script's stdin when run through `docker exec -i` / `compose exec -T`, so queries get /dev/null and
# the transaction is passed by heredoc: otherwise a query would swallow the confirmation answer.
q() { $PSQL -v ON_ERROR_STOP=1 -tAq -c "$1" </dev/null; }

confirm() {
  [ "${YES:-}" = 1 ] && return 0
  local ans
  read -r -p "Gõ 'dong y' để tiếp tục: " ans || ans=
  [ "$ans" = "dong y" ] || die "Đã hủy, sổ ghi không đổi."
}

has_backup() { [ "$(q "SELECT to_regnamespace('demo_sao_luu') IS NOT NULL")" = t ]; }

cmd=${1:-}
case "$cmd" in
  sua)
    id=${2:-}
    [[ "$id" =~ $UUID_RE ]] || die "Mã văn bản không phải UUID: '$id'"
    id=${id,,}
    [ "$(q "SELECT count(*) FROM api.document_events WHERE document_id = '$id' AND kind = 'thu-hoi'")" = 1 ] \
      || die "Giấy $id chưa có sự kiện thu hồi, không có gì để xóa."
    ! has_backup || die "Đã có bản sao lưu demo_sao_luu: chạy 'hoan-tac' trước."
    echo "Sẽ xóa dòng thu hồi của giấy $id và tính lại băm các dòng sau nó."
    confirm
    $PSQL -v ON_ERROR_STOP=1 -q <<SQL >/dev/null
BEGIN;
CREATE SCHEMA demo_sao_luu;
CREATE TABLE demo_sao_luu.document_events AS TABLE api.document_events;
ALTER TABLE api.document_events DISABLE TRIGGER USER;
DO \$\$
DECLARE gone bigint; r api.document_events; prev text; next_hash text;
BEGIN
  SELECT e.seq INTO gone FROM api.document_events e WHERE e.document_id = '$id' AND e.kind = 'thu-hoi';
  DELETE FROM api.document_events WHERE seq = gone;
  SELECT e.hash INTO prev FROM api.document_events e WHERE e.seq < gone ORDER BY e.seq DESC LIMIT 1;
  FOR r IN SELECT * FROM api.document_events e WHERE e.seq > gone ORDER BY e.seq LOOP
    next_hash := api.document_event_hash(prev, r.document_id, r.kind, r.reason, r.actor, r.at);
    UPDATE api.document_events SET prev_hash = prev, hash = next_hash WHERE seq = r.seq;
    prev := next_hash;
  END LOOP;
END \$\$;
ALTER TABLE api.document_events ENABLE TRIGGER USER;
COMMIT;
SQL
    echo "api.verify_ledger(): $(q 'SELECT api.verify_ledger()')"
    echo "Quét lại giấy $id để thấy KHÔNG XÁC MINH ĐƯỢC."
    ;;
  hoan-tac)
    has_backup || die "Không có bản sao lưu demo_sao_luu, không có gì để hoàn tác."
    echo "Cảnh báo: sự kiện ghi sau lúc sửa sẽ mất."
    confirm
    $PSQL -v ON_ERROR_STOP=1 -q <<'SQL' >/dev/null
BEGIN;
ALTER TABLE api.document_events DISABLE TRIGGER USER;
DELETE FROM api.document_events;
INSERT INTO api.document_events SELECT * FROM demo_sao_luu.document_events;
ALTER TABLE api.document_events ENABLE TRIGGER USER;
DROP SCHEMA demo_sao_luu CASCADE;
COMMIT;
SQL
    echo "api.verify_ledger(): $(q 'SELECT api.verify_ledger()')"
    echo "Đã hoàn tác."
    ;;
  *) die "Dùng: DEMO=1 $0 sua <mã văn bản> | hoan-tac" ;;
esac
