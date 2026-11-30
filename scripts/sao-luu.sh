#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Sao lưu toàn bộ dữ liệu của hệ thống đang chạy vào một thư mục (mặc định sao-luu/<ngày-giờ>/):
#   postgres.sql.gz   mọi cơ sở dữ liệu trong Postgres (app, keycloak, flowable, mattermost) bằng pg_dumpall
#   <volume>.tar.gz   tệp đính kèm (s3data), luồng Node-RED (nrdata), tệp Chat (mmdata, nếu có)
#   env               bản chép .env: mật khẩu và khóa phải khớp với cơ sở dữ liệu khi khôi phục
#   manifest.txt, SHA256SUMS
# Không sao lưu: model AI (ollama, tải lại được) và jwks (lấy lại từ Keycloak khi khởi động).
# Thư mục chứa mật khẩu (env): giữ nó ở chỗ chỉ người quản trị đọc được.
# Khôi phục: ./scripts/khoi-phuc.sh <thư mục>
set -euo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1 COMPOSE_PATH_SEPARATOR=:

die() { echo "Lỗi: $*" >&2; exit 1; }
case "${1:-}" in -h|--help) sed -n '3,10p' "$0" | sed 's/^# \{0,1\}//'; echo "Cách dùng: ./scripts/sao-luu.sh [thư mục]"; exit 0 ;; esac
[ $# -le 1 ] || die "Cách dùng: ./scripts/sao-luu.sh [thư mục]"
[ -f .env ] || die "không có .env: hệ thống chưa cài ở đây."
set -a; . ./.env; set +a
project="${COMPOSE_PROJECT_NAME:-placetflow}"

dest="${1:-sao-luu/$(date +%Y%m%d-%H%M%S)}"
[ ! -e "$dest" ] || die "$dest đã có, chọn thư mục khác."
docker compose ps --status running --services | grep -qx postgres || die "Postgres chưa chạy (./scripts/up.sh trước)."
img=$(docker compose config --images postgres)

# Written beside the destination and renamed at the end, so a failed backup never looks like a finished one.
tmp="$dest.dang-ghi"
rm -rf "$tmp"; mkdir -p "$tmp"
paused=""
cleanup() { [ -z "$paused" ] || docker compose unpause $paused >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT
start=$(date +%s)

echo "Sao lưu Postgres…"
docker compose exec -T postgres pg_dumpall -U postgres | gzip > "$tmp/postgres.sql.gz"
gzip -dc "$tmp/postgres.sql.gz" | tail -n 5 | grep -q 'PostgreSQL database cluster dump complete' || die "bản dump Postgres không trọn vẹn."

# The service writing each volume is paused while it is read, so the archive is one consistent moment.
declare -A WRITER=([s3data]=storage [nrdata]=nodered [mmdata]=mattermost)
for v in s3data nrdata mmdata; do
  docker volume inspect "${project}_$v" >/dev/null 2>&1 || continue
  svc=${WRITER[$v]}
  if docker compose ps --status running --services | grep -qx "$svc"; then docker compose pause "$svc" >/dev/null; paused=$svc; fi
  echo "Sao lưu volume $v…"
  docker run --rm -v "${project}_$v:/v:ro" --entrypoint tar "$img" czf - -C /v . > "$tmp/$v.tar.gz"
  if [ -n "$paused" ]; then docker compose unpause "$paused" >/dev/null; paused=""; fi
done

cp .env "$tmp/env"
(cd "$tmp" && sha256sum -- * > SHA256SUMS)
{
  echo "ngay: $(date '+%Y-%m-%d %H:%M:%S %z')"
  echo "du_an: $project"
  echo "git: $(git rev-parse HEAD 2>/dev/null || echo khong-ro)"
  echo "postgres_image: $img"
  echo "tep:"
  (cd "$tmp" && for f in *; do [ "$f" = SHA256SUMS ] || printf '  %s %s\n' "$f" "$(wc -c < "$f" | tr -d ' ')"; done)
} > "$tmp.manifest"
mv "$tmp.manifest" "$tmp/manifest.txt"

mv "$tmp" "$dest"
trap - EXIT
echo "Đã sao lưu vào $dest ($(du -sh "$dest" | cut -f1), $(( $(date +%s) - start )) giây)."
