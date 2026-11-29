#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Khôi phục hệ thống về một bản sao lưu của scripts/sao-luu.sh. Mọi dữ liệu hiện có (hồ sơ, văn bản, tài khoản, tệp,
# tin nhắn Chat) được thay bằng dữ liệu trong bản sao lưu; trước khi xóa, trạng thái hiện tại được tự sao lưu vào
# sao-luu/truoc-khoi-phuc-<ngày-giờ>/ để còn quay lại được.
#   --yes          không hỏi xác nhận
#   --env sao-luu  dùng .env trong bản sao lưu (.env hiện tại được giữ lại thành .env.truoc-khoi-phuc)
#   --env hien-tai giữ .env hiện tại (chỉ đúng khi mật khẩu trong hai tệp giống nhau)
# Giấy cấp sau thời điểm sao lưu sẽ báo KHÔNG XÁC MINH ĐƯỢC: sổ ghi khi đó thật sự đã mất các dòng đó (docs/LIMITATIONS.md).
set -euo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1 COMPOSE_PATH_SEPARATOR=:

die() { echo "Lỗi: $*" >&2; exit 1; }
usage() { echo "Cách dùng: ./scripts/khoi-phuc.sh <thư mục sao lưu> [--yes] [--env sao-luu|hien-tai]" >&2; exit 1; }
src="" yes=0 envmode=""
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) sed -n '3,9p' "$0" | sed 's/^# \{0,1\}//'; usage ;;
    --yes|-y) yes=1; shift ;;
    --env) [ $# -ge 2 ] || usage; envmode=$2; shift 2 ;;
    -*) usage ;;
    *) [ -z "$src" ] || usage; src=$1; shift ;;
  esac
done
[ -n "$src" ] || usage
case "$envmode" in ''|sao-luu|hien-tai) ;; *) usage ;; esac

# Checked before anything is touched.
[ -f "$src/manifest.txt" ] && [ -f "$src/SHA256SUMS" ] || die "$src không phải bản sao lưu (thiếu manifest.txt hoặc SHA256SUMS)."
[ -f "$src/postgres.sql.gz" ] && [ -f "$src/env" ] || die "$src thiếu postgres.sql.gz hoặc env."
(cd "$src" && sha256sum --quiet -c SHA256SUMS) || die "tệp trong $src không khớp SHA256SUMS: bản sao lưu bị hỏng hoặc bị sửa."
gzip -t "$src/postgres.sql.gz" || die "postgres.sql.gz hỏng."

if [ -f .env ] && cmp -s .env "$src/env"; then envmode=giong
elif [ -z "$envmode" ]; then
  if [ "$yes" = 1 ] || [ ! -t 0 ]; then die ".env hiện tại khác .env trong bản sao lưu: chọn --env sao-luu hoặc --env hien-tai."; fi
  printf '.env hiện tại khác .env trong bản sao lưu (mật khẩu phải khớp cơ sở dữ liệu được khôi phục).\n  1) Dùng .env của bản sao lưu (khuyên dùng)  2) Giữ .env hiện tại: '
  read -r c; case "$c" in 2) envmode=hien-tai ;; *) envmode=sao-luu ;; esac
fi

echo "Khôi phục từ $src:"; sed 's/^/  /' "$src/manifest.txt"
if [ "$yes" != 1 ]; then
  printf 'Mọi dữ liệu hiện có sẽ được thay bằng bản sao lưu này (trạng thái hiện tại được sao lưu trước). Tiếp tục? [y/N] '
  read -r ans; case "$ans" in y|Y|yes|YES) ;; *) echo "Đã hủy."; exit 1 ;; esac
fi
start=$(date +%s)

# The current state first, so a wrong restore can itself be undone.
if [ -f .env ]; then
  set -a; . ./.env; set +a
  docker compose up -d --wait postgres >/dev/null
  before="sao-luu/truoc-khoi-phuc-$(date +%Y%m%d-%H%M%S)"
  ./scripts/sao-luu.sh "$before"
fi

if [ "$envmode" = sao-luu ]; then
  [ ! -f .env ] || cp .env .env.truoc-khoi-phuc
  cp "$src/env" .env
fi
set -a; . ./.env; set +a
project="${COMPOSE_PROJECT_NAME:-placetflow}"
img=$(docker compose config --images postgres)

echo "Dừng hệ thống…"
docker compose down --remove-orphans
docker volume rm -f "${project}_pgdata" "${project}_jwks" "${project}_s3data" "${project}_nrdata" "${project}_mmdata" >/dev/null

# Labelled the way Compose labels its own volumes, so the next "up" adopts them without a warning.
vol() { docker volume create --label "com.docker.compose.project=$project" --label "com.docker.compose.volume=$1" "${project}_$1" >/dev/null; }
for v in s3data nrdata mmdata; do
  [ -f "$src/$v.tar.gz" ] || continue
  echo "Khôi phục volume $v…"
  vol "$v"
  docker run --rm -i -v "${project}_$v:/v" --entrypoint tar "$img" xzf - -C /v < "$src/$v.tar.gz"
done

# A bare Postgres on the empty volume (no init script of ours), so the dump alone decides the roles and databases.
echo "Khôi phục Postgres…"
db="${project}-khoi-phuc-pg"
docker rm -f "$db" >/dev/null 2>&1 || true
vol pgdata
docker run -d --name "$db" -e POSTGRES_PASSWORD="$POSTGRES_PASSWORD" -v "${project}_pgdata:/var/lib/postgresql/data" "$img" >/dev/null
trap 'docker rm -f "$db" >/dev/null 2>&1 || true' EXIT
for _ in $(seq 60); do
  # The image's first start runs initdb, restarts once, then accepts connections for good.
  docker exec "$db" pg_isready -U postgres -q 2>/dev/null && docker logs "$db" 2>&1 | grep -q 'PostgreSQL init process complete' && break
  sleep 2
done
docker exec "$db" pg_isready -U postgres -q || die "Postgres tạm không khởi động được (docker logs $db)."
log=$(gzip -dc "$src/postgres.sql.gz" | docker exec -i "$db" psql -U postgres -d postgres -X -q 2>&1 >/dev/null || true)
# The only expected error: the dump creates the role postgres, which initdb already made.
errors=$(printf '%s\n' "$log" | grep 'ERROR' | grep -v 'role "postgres" already exists' || true)
[ -z "$errors" ] || { printf '%s\n' "$errors" | head -20 >&2; die "nạp Postgres có lỗi. Trạng thái trước khi khôi phục: ${before:-không có}."; }
docker stop "$db" >/dev/null

echo "Khởi động lại hệ thống…"
# As in up.sh: --wait also fails on one-shot containers that finished; only a real failure stops here.
if ! docker compose up -d --wait; then
  bad=$(docker compose ps -a --format '{{.Service}} {{.State}} {{.ExitCode}} {{.Health}}' $(docker compose config --services) | awk '($2 == "exited" && $3 != 0) || $4 == "unhealthy" || $2 == "restarting" || $2 == "created"')
  [ -z "$bad" ] || { echo "$bad" >&2; die "dịch vụ chưa chạy được sau khôi phục."; }
fi
# smoke.sh runs without MSYS_NO_PATHCONV: on Git Bash its curl -o /dev/null needs the path converted.
env -u MSYS_NO_PATHCONV ./scripts/smoke.sh || echo "Cảnh báo: smoke.sh có mục FAIL ở trên." >&2
echo "Đã khôi phục từ $src ($(( $(date +%s) - start )) giây).${before:+ Trạng thái trước đó: $before}"
