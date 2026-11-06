#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Cảnh báo: đặt lại toàn bộ dữ liệu demo (chế độ trong .env) về trạng thái mới cài. Mọi hồ sơ, văn bản đã cấp và tài khoản
# thêm sau khi cài sẽ mất; realm Keycloak được nạp lại từ tệp cấu hình. Volume model AI (ollama) và tệp .env được giữ nguyên.
set -euo pipefail
cd "$(dirname "$0")/.."

yes=0
case "${1:-}" in
  --yes|-y) yes=1 ;;
  "") ;;
  *) echo "Cách dùng: ./scripts/reset-demo.sh [--yes|-y]" >&2; exit 1 ;;
esac

if [ "$yes" != 1 ]; then
  printf "Mọi hồ sơ, văn bản đã cấp và tài khoản thêm sau khi cài sẽ bị xóa. Tiếp tục? [y/N] "
  read -r ans
  case "$ans" in
    y|Y|yes|YES) ;;
    *) echo "Đã hủy."; exit 1 ;;
  esac
fi

if [ -f .env ]; then
  set -a; . ./.env; set +a
fi
export COMPOSE_PATH_SEPARATOR=:
project="${COMPOSE_PROJECT_NAME:-dxos}"

docker compose down --remove-orphans
docker volume rm -f "${project}_pgdata" "${project}_jwks" "${project}_s3data"
./scripts/up.sh
