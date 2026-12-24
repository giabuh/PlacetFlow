#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Checks host prerequisites before starting the PlacetFlow stack. Works on Linux and Windows Git Bash.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && { set -a; . ./.env; set +a; }

fail=0
ok() { echo "✓ $1"; }
bad() { echo "✗ $1"; echo "  → Cách sửa: $2"; fail=1; }

# 1. Docker Engine (>= 24)
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  dver=$(docker version --format '{{.Server.Version}}' 2>/dev/null || echo 0)
  dmaj=${dver%%.*}
  if [ "${dmaj:-0}" -ge 24 ] 2>/dev/null; then
    ok "Docker: v$dver"
  else
    bad "Docker: v$dver (cần >= 24.0)" "Cập nhật Docker Engine / Docker Desktop lên bản 24+"
  fi
else
  bad "Docker: chưa cài hoặc chưa bật daemon" "Cài và khởi động Docker Desktop / Docker Engine (>= 24)"
fi

# 2. Docker Compose (>= 2.20)
cver=$(docker compose version --short 2>/dev/null || true)
cver=${cver#v}
cmaj=${cver%%.*}
crest=${cver#*.}
cmin=${crest%%.*}
if [ -n "$cver" ] && { [ "${cmaj:-0}" -gt 2 ] || { [ "${cmaj:-0}" -eq 2 ] && [ "${cmin:-0}" -ge 20 ]; }; } 2>/dev/null; then
  ok "Docker Compose: v$cver"
else
  bad "Docker Compose: ${cver:-chưa có} (cần >= 2.20)" "Cài đặt docker-compose-plugin >= v2.20"
fi

# 3. RAM (/proc/meminfo: MemAvailable on Linux; fallback to MemFree / MemTotal on Git Bash)
mem_avail_kb=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo 2>/dev/null || true)
mem_free_kb=$(awk '/^MemFree:/ {print $2}' /proc/meminfo 2>/dev/null || true)
mem_total_kb=$(awk '/^MemTotal:/ {print $2}' /proc/meminfo 2>/dev/null || true)
if [ -n "$mem_avail_kb" ]; then
  avail_mb=$((mem_avail_kb / 1024))
  total_mb=$((mem_total_kb / 1024))
  if [ "$avail_mb" -ge 3072 ]; then
    ok "RAM: còn trống ${avail_mb} MB / tổng ${total_mb} MB (đo theo MemAvailable)"
  else
    bad "RAM: chỉ còn ${avail_mb} MB (đo theo MemAvailable, cần >= 3072 MB)" "Đóng bớt ứng dụng hoặc tăng RAM cho máy"
  fi
elif [ -n "$mem_free_kb" ]; then
  free_mb=$((mem_free_kb / 1024))
  total_mb=$((${mem_total_kb:-0} / 1024))
  if [ "$free_mb" -ge 3072 ]; then
    ok "RAM: còn trống ${free_mb} MB / tổng ${total_mb} MB (đo theo MemFree)"
  elif [ "$total_mb" -ge 4096 ]; then
    ok "RAM: MemFree ${free_mb} MB / MemTotal ${total_mb} MB (Git Bash kiểm theo MemTotal >= 4096 MB)"
  else
    bad "RAM: MemFree ${free_mb} MB / MemTotal ${total_mb} MB (cần >= 4096 MB)" "Đóng bớt ứng dụng hoặc nâng cấp RAM"
  fi
else
  ok "RAM: không có /proc/meminfo, bỏ qua kiểm tự động"
fi

# 4. Disk space (>= 5 GB free)
disk_kb=$(df -Pk . | awk 'NR==2 {print $4}')
disk_gb=$((disk_kb / 1024 / 1024))
if [ "$disk_gb" -ge 5 ]; then
  ok "Ổ đĩa: còn trống ${disk_gb} GB"
else
  bad "Ổ đĩa: chỉ còn ${disk_gb} GB (cần >= 5 GB)" "Dọn bớt dung lượng hoặc chạy docker system prune"
fi

# 5. Core ports (9080 APISIX Gateway, 127.0.0.1:8081 Keycloak Admin Console): either free or held by a running Docker container of this stack
check_port() {
  local port=$1 label=$2
  local holder
  holder=$(docker ps --filter "publish=$port" --format '{{.Names}}' 2>/dev/null | head -n1 || true)
  if [ -n "$holder" ]; then
    ok "Cổng $port ($label): đang do container $holder giữ"
  elif (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    bad "Cổng $port ($label): đang bị tiến trình khác chiếm" "Dừng tiến trình đang giữ cổng $port trước khi chạy docker compose up"
  else
    ok "Cổng $port ($label): còn trống"
  fi
}
check_port "${GATEWAY_PORT:-9080}" "APISIX Gateway"
check_port "${KEYCLOAK_ADMIN_PORT:-8081}" "Keycloak Admin Console (127.0.0.1)"

# 6. NVIDIA GPU in Docker (optional; CPU works as fallback)
if docker info 2>/dev/null | grep -qi nvidia; then
  ok "GPU NVIDIA: Docker dùng được runtime nvidia"
else
  echo "ℹ GPU NVIDIA: Docker chưa bật runtime nvidia (AI sẽ chạy bằng CPU hoặc dùng COMPOSE_FILE=docker-compose.yml:app/compose.yml)"
fi

# 7. Host tools: up.sh reads .env with jq, smoke.sh calls curl, and the sample requests are seeded with Node.js (--env-file needs >= 20.6)
for tool in curl jq; do
  if command -v "$tool" >/dev/null 2>&1; then ok "$tool: có"; else bad "$tool: chưa cài" "Cài $tool bằng trình quản lý gói của hệ điều hành"; fi
done
nver=$(node --version 2>/dev/null || true)
nver=${nver#v}
nmaj=${nver%%.*}
nrest=${nver#*.}
nmin=${nrest%%.*}
if [ -n "$nver" ] && { [ "${nmaj:-0}" -gt 22 ] || { [ "${nmaj:-0}" -eq 22 ] && [ "${nmin:-0}" -ge 18 ]; }; } 2>/dev/null; then
  ok "Node.js: v$nver"
else
  nlabel=${nver:+v$nver}
  bad "Node.js: ${nlabel:-chưa cài} (cần >= 22.18 để chạy mã TypeScript)" "Cài Node.js 22 LTS bản mới nhất từ https://nodejs.org"
fi

# 8. Running stack (only when it is up). Warn only, never sets fail: up.sh runs this script first, and it must still start to recover a sick stack.
warn() { echo "✗ $1"; echo "  → Cách sửa: $2"; }
check_stack() {
  local svcs running gw sick code issuer
  export COMPOSE_PATH_SEPARATOR=:
  if ! svcs=$(docker compose config --services 2>/dev/null) || ! running=$(docker compose ps --status running --services 2>/dev/null); then
    if [ ! -f .env ]; then echo "ℹ Chưa có tệp .env (bản mới, ./scripts/up.sh sẽ tạo): chưa có dịch vụ nào để kiểm"; return; fi
    echo "ℹ Không đọc được trạng thái Compose (.env lỗi hoặc Docker chưa bật): bỏ qua phần kiểm dịch vụ"; return
  fi
  # Only the services of the active profiles, as up.sh does: a stale container of a profile turned off is ignored.
  running=$(grep -Fxf <(echo "$svcs") <<<"$running" || true)
  if [ -z "$running" ]; then echo "ℹ Hệ thống chưa chạy: bỏ qua phần kiểm dịch vụ (./scripts/up.sh để dựng)"; return; fi
  gw=${PLACETFLOW_URL:-http://localhost:${GATEWAY_PORT:-9080}}
  # shellcheck disable=SC2086 # one argument per service name
  sick=$(docker compose ps -a --format '{{.Service}} {{.State}} {{.ExitCode}} {{.Health}}' $svcs 2>/dev/null \
    | awk '$4 == "unhealthy" || $4 == "starting" || $2 == "restarting" || ($2 == "exited" && $3 != 0) {printf "%s(%s%s) ", $1, $2, ($4 != "" ? "/" $4 : "")}' || true)
  if [ -z "$sick" ]; then ok "Dịch vụ: mọi container đang chạy đều khỏe"
  else warn "Dịch vụ chưa khỏe: $sick" "Đợi 20–30 giây rồi chạy lại (storage cần ~20 giây sau sao lưu); nếu vẫn lỗi: docker compose logs --tail 50 <tên dịch vụ>"; fi
  code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' "$gw/" 2>/dev/null || true)
  if [ "${code:-000}" -ge 200 ] && [ "${code:-000}" -lt 500 ] 2>/dev/null; then ok "Ứng dụng: $gw trả HTTP $code"
  else warn "Ứng dụng: $gw không trả lời (HTTP ${code:-000})" "Kiểm docker compose ps và docker compose logs gateway app; nếu địa chỉ khác, đặt PLACETFLOW_URL trong .env"; fi
  issuer=$(curl -sf -m 5 "$gw/auth/realms/placetflow/.well-known/openid-configuration" 2>/dev/null | jq -r .issuer 2>/dev/null || true)
  if [ -n "$issuer" ] && [ "$issuer" != null ]; then ok "Keycloak: realm placetflow trả lời (issuer $issuer)"
  else warn "Keycloak: realm placetflow không trả lời" "Keycloak khởi động lại thì đăng nhập lỗi 500/502 khoảng 6 giây rồi tự lành; chờ rồi chạy lại, nếu vẫn lỗi: docker compose logs --tail 50 keycloak"; fi
}
check_stack

# 9. Keycloak mode against PUBLIC_URL: a mismatch only warns (start-dev on https works, start on http is for a test run).
check_keycloak_mode() {
  local mode=${KEYCLOAK_MODE:-start-dev} url=${PUBLIC_URL:-http://localhost:9080}
  case "$mode" in
    start-dev | start) ok "Keycloak: chế độ $mode" ;;
    *) bad "KEYCLOAK_MODE=$mode không hợp lệ" "Để trống hoặc đặt start-dev (bản demo), start (chạy thật sau proxy HTTPS) trong .env" ;;
  esac
  if [ "$mode" = start ] && [[ $url != https://* ]]; then
    echo "⚠ KEYCLOAK_MODE=start nhưng PUBLIC_URL=$url không phải https: chạy thật cần proxy HTTPS và PUBLIC_URL=https://<tên miền>"
  elif [ "$mode" = start-dev ] && [[ $url == https://* ]]; then
    echo "⚠ PUBLIC_URL là https nhưng Keycloak chạy start-dev (bản demo): chạy thật đặt KEYCLOAK_MODE=start trong .env"
  fi
}
check_keycloak_mode

exit $fail
