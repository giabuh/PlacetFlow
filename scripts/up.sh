#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# One command from a fresh clone to a running demo: .env, host check, build, wait until healthy, then the addresses.
set -euo pipefail
cd "$(dirname "$0")/.."
# A fresh clone on a terminal picks its sample; no terminal (CI) or an existing .env keeps the default/the choice made.
if [ ! -f .env ] && [ -t 0 ]; then
  printf 'Chọn bản cài: 1) Demo doanh nghiệp (mặc định)  2) Demo trường học  3) Bản sạch (chỉ tài khoản quan.tri): '
  read -r mau || mau=1
  if [ "$mau" = 2 ]; then ./scripts/init-env.sh --truong >/dev/null; fi
  if [ "$mau" = 3 ]; then
    printf 'Tên đơn vị (in trên giấy): '
    read -r ten || ten=""
    ./scripts/init-env.sh --sach "$ten" >/dev/null || exit 1
  fi
fi
./scripts/init-env.sh
if [ "${SKIP_DOCTOR:-}" != 1 ]; then ./scripts/doctor.sh || { echo "Sửa các mục trên rồi chạy lại (bỏ qua: SKIP_DOCTOR=1)."; exit 1; }; fi
set -a; . ./.env; set +a
case "${KEYCLOAK_MODE:-start-dev}" in
  start-dev | start) ;;
  *) echo "KEYCLOAK_MODE=$KEYCLOAK_MODE không hợp lệ: để trống hoặc start-dev (bản demo), start (chạy thật sau proxy HTTPS)." >&2; exit 1 ;;
esac
export COMPOSE_PATH_SEPARATOR=:
# Keycloak checks the first passwords against the realm's password policy and does not start on a new database when one is too short.
for name in DEMO_USER_PASSWORD QUAN_TRI_PASSWORD; do
  value=${!name:-12345678}; [ ${#value} -ge 8 ] || echo "Cảnh báo: $name trong .env ngắn hơn 8 ký tự, bản cài mới sẽ không khởi động được. Hãy đặt mật khẩu dài hơn." >&2
done
# --wait also fails on a one-shot container that finished its job (ollama-pull-embed exits 0): only a container that
# exited with an error or is unhealthy stops the start here. Only the services of the active profiles count: an old container
# of a profile turned off may still be listed.
# Built first: a failed build used to leave no new container, so the check below found nothing wrong and printed "ready".
docker compose build || { echo "Build image lỗi, hệ thống chưa chạy (xem lỗi ở trên)." >&2; exit 1; }
# The gateway reads its mounted routes (apisix.yaml) only at start: restart a running one so pulled route changes apply.
[ -z "$(docker compose ps -q gateway 2>/dev/null)" ] || docker compose restart gateway >/dev/null
if ! docker compose up -d --wait; then
  bad=$(docker compose ps -a --format '{{.Service}} {{.State}} {{.ExitCode}} {{.Health}}' $(docker compose config --services) | awk '($2 == "exited" && $3 != 0) || $4 == "unhealthy" || $2 == "restarting" || $2 == "created"')
  if [ -n "$bad" ]; then echo "Dịch vụ chưa chạy được:" >&2; echo "$bad" >&2; exit 1; fi
fi
# Like the seed below: a failed plugin grant only disables installing plugins, so warn and keep starting.
./scripts/setup-plugin.sh || echo "Cảnh báo: chưa cài được plugin cho tới khi chạy lại: ./scripts/setup-plugin.sh" >&2
./scripts/setup-accounts.sh || echo "Cảnh báo: ai cũng tự đổi được họ tên của mình cho tới khi chạy lại: ./scripts/setup-accounts.sh" >&2
if [ "${PASSKEY_STEP_UP:-on}" = off ]; then
  echo "Xác nhận bằng passkey đang tắt (PASSKEY_STEP_UP=off). Gắn lại luồng đăng nhập cũ một lần: ./scripts/setup-passkey.sh --undo" >&2
else
  ./scripts/setup-passkey.sh || echo "Cảnh báo: chưa bật được passkey cho tới khi chạy lại: ./scripts/setup-passkey.sh" >&2
fi
case ",${COMPOSE_PROFILES:-}," in *,chat,*) ./scripts/setup-chat.sh ;; esac
if [ "${MCP_ENABLED:-}" = 1 ]; then ./scripts/setup-mcp.sh; fi

# Sample requests for every demo account, once per fresh database; a failed seed leaves the system running.
if command -v node >/dev/null; then
  node --env-file=.env scripts/seed-demo.mts || echo "Cảnh báo: seed dữ liệu mẫu chưa xong; chạy lại: node --env-file=.env scripts/seed-demo.mts --force" >&2
else
  echo "Bỏ qua seed dữ liệu mẫu: chưa cài node." >&2
fi

realm_file="${KEYCLOAK_REALM_FILE:-./platform/keycloak/realm-doanh-nghiep.json}"
echo ""
echo "Hệ thống đã sẵn sàng:"
echo "  Ứng dụng và cổng API: ${PUBLIC_URL:-http://localhost:9080}"
echo "  Quản trị Keycloak (chỉ trên máy này): http://127.0.0.1:${KEYCLOAK_ADMIN_PORT:-8081}/auth/admin"
echo ""
echo "Tài khoản trong realm (${realm_file}):"
jq -r '.users[] | select(.username | startswith("service-account") | not) | "  - " + .username' "$realm_file"
echo ""
echo "Xem mật khẩu tài khoản thử: grep '^DEMO_USER_PASSWORD=' .env"
if [ "${DEMO_DATA:-true}" = false ]; then echo "Xem mật khẩu quan.tri: grep '^QUAN_TRI_PASSWORD=' .env (không có dòng này thì là DEMO_USER_PASSWORD)"; fi
echo "Xem mật khẩu quản trị Keycloak: grep '^KEYCLOAK_ADMIN_PASSWORD=' .env"
