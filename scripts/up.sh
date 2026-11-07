#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# One command from a fresh clone to a running demo: .env, host check, build, wait until healthy, then the addresses.
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/init-env.sh
if [ "${SKIP_DOCTOR:-}" != 1 ]; then ./scripts/doctor.sh || { echo "Sửa các mục trên rồi chạy lại (bỏ qua: SKIP_DOCTOR=1)."; exit 1; }; fi
set -a; . ./.env; set +a
export COMPOSE_PATH_SEPARATOR=:
docker compose up -d --build --wait
case ",${COMPOSE_PROFILES:-}," in *,chat,*) ./scripts/setup-chat.sh ;; esac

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
