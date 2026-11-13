#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# One command from a fresh clone to a running demo: .env, host check, build, wait until healthy, then the addresses.
set -euo pipefail
cd "$(dirname "$0")/.."
# A fresh clone on a terminal picks its sample; no terminal (CI) or an existing .env keeps the default/the choice made.
if [ ! -f .env ] && [ -t 0 ]; then
  printf 'Chọn bộ mẫu: 1) Doanh nghiệp (mặc định)  2) Trường học: '
  read -r mau || mau=1
  if [ "$mau" = 2 ]; then ./scripts/init-env.sh --truong >/dev/null; fi
fi
./scripts/init-env.sh
if [ "${SKIP_DOCTOR:-}" != 1 ]; then ./scripts/doctor.sh || { echo "Sửa các mục trên rồi chạy lại (bỏ qua: SKIP_DOCTOR=1)."; exit 1; }; fi
set -a; . ./.env; set +a
export COMPOSE_PATH_SEPARATOR=:
# --wait also fails on a one-shot container that finished its job (ollama-pull-embed exits 0): only a container that
# exited with an error or is unhealthy stops the start here. Only the services of the active profiles count: an old container
# of a profile turned off may still be listed.
if ! docker compose up -d --build --wait; then
  bad=$(docker compose ps -a --format '{{.Service}} {{.State}} {{.ExitCode}} {{.Health}}' $(docker compose config --services) | awk '($2 == "exited" && $3 != 0) || $4 == "unhealthy" || $2 == "restarting"')
  if [ -n "$bad" ]; then echo "Dịch vụ chưa chạy được:" >&2; echo "$bad" >&2; exit 1; fi
fi
case ",${COMPOSE_PROFILES:-}," in *,chat,*) ./scripts/setup-chat.sh ;; esac

# Sample requests for every demo account, once per fresh database; a failed seed leaves the system running.
if command -v node >/dev/null; then
  node --env-file=.env scripts/seed-demo.mjs || echo "Cảnh báo: seed dữ liệu mẫu chưa xong; chạy lại: node --env-file=.env scripts/seed-demo.mjs --force" >&2
else
  echo "Bỏ qua seed dữ liệu mẫu: chưa cài node." >&2
fi

realm_file="${KEYCLOAK_REALM_FILE:-./platform/keycloak/realm-doanh-nghiep.json}"
echo ""
echo "Hệ thống đã sẵn sàng:"
echo "  Ứng dụng và cổng API: ${PUBLIC_URL:-http://localhost:9080}"
echo "  Quản trị Keycloak (chỉ trên máy này): http://127.0.0.1:8081/auth/admin"
echo ""
echo "Tài khoản trong realm (${realm_file}):"
jq -r '.users[] | select(.username | startswith("service-account") | not) | "  - " + .username' "$realm_file"
echo ""
echo "Xem mật khẩu tài khoản thử: grep '^DEMO_USER_PASSWORD=' .env"
echo "Xem mật khẩu quản trị Keycloak: grep '^KEYCLOAK_ADMIN_PASSWORD=' .env"
