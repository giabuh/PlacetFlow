#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Cảnh báo: đặt lại toàn bộ dữ liệu demo về trạng thái mới cài. Mọi hồ sơ, văn bản đã cấp và tài khoản
# thêm sau khi cài sẽ mất; realm Keycloak được nạp lại từ tệp cấu hình. Tin nhắn và tệp của Chat cũng mất (cơ sở dữ liệu
# Chat nằm trong pgdata, tệp đính kèm trong mmdata), nhật ký của Node-RED cũng vậy. Volume model AI (ollama) được giữ nguyên.
#   --goi mac-dinh demo doanh nghiệp mặc định (dữ liệu mẫu SQL, realm-doanh-nghiep.json)
#   --goi truong   demo trường học (dữ liệu mẫu SQL, realm-placetflow.json)
#   --goi <tên>    bản cài sạch, rồi cài gói app/goi/<tên>/ bằng scripts/cai-goi.sh (ví dụ --goi doanh-nghiep)
# Có --goi thì lựa chọn được ghi vào .env (DEMO_PACK, DEMO_DATA, KEYCLOAK_REALM_FILE, ORG_NAME) để scripts/up.sh lần sau chạy đúng
# chế độ; các dòng khác của .env giữ nguyên. Không có --goi: trên terminal (không --yes) thì hỏi
# chọn bộ mẫu; ngoài terminal hoặc có --yes thì dùng DEMO_PACK đã ghi, chưa ghi thì .env không bị đổi gì.
set -euo pipefail
cd "$(dirname "$0")/.."

yes=0
pack=""
usage() { echo "Cách dùng: ./scripts/reset-demo.sh [--yes|-y] [--goi mac-dinh|truong|<tên gói trong app/goi>]" >&2; exit 1; }
while [ $# -gt 0 ]; do
  case "$1" in
    --yes|-y) yes=1; shift ;;
    --goi) [ $# -ge 2 ] || usage; pack=$2; shift 2 ;;
    *) usage ;;
  esac
done

get() { [ -f .env ] && grep "^$1=" .env | cut -d= -f2- || true; }
# Without --goi, a terminal and no --yes, ask which sample to install (the wipe confirmation below still follows).
if [ -z "$pack" ] && [ "$yes" != 1 ] && [ -t 0 ]; then
  printf 'Chọn bộ mẫu: 1) Doanh nghiệp (mặc định)  2) Trường học: '
  read -r mau || mau=1
  if [ "$mau" = 2 ]; then pack=truong; else pack=mac-dinh; fi
fi
pack=${pack:-$(get DEMO_PACK)}
if [ -n "$pack" ]; then
  [[ $pack =~ ^[a-z0-9-]+$ ]] || usage
  if [ "$pack" != truong ] && [ "$pack" != mac-dinh ] && [ ! -f "app/goi/$pack/goi.json" ]; then echo "Không có gói app/goi/$pack/ (cần goi.json)" >&2; exit 1; fi
fi

if [ "$yes" != 1 ]; then
  printf "Mọi hồ sơ, văn bản đã cấp và tài khoản thêm sau khi cài sẽ bị xóa%s. Tiếp tục? [y/N] " "${pack:+ (gói: $pack)}"
  read -r ans
  case "$ans" in
    y|Y|yes|YES) ;;
    *) echo "Đã hủy."; exit 1 ;;
  esac
fi

if [ -n "$pack" ]; then ./scripts/init-env.sh --goi "$pack" >/dev/null; fi

if [ -f .env ]; then
  set -a; . ./.env; set +a
fi
export COMPOSE_PATH_SEPARATOR=:
project="${COMPOSE_PROJECT_NAME:-placetflow}"

docker compose down --remove-orphans
docker volume rm -f "${project}_pgdata" "${project}_jwks" "${project}_s3data" "${project}_mmdata" "${project}_nrdata"
./scripts/up.sh
if [ -n "$pack" ] && [ "$pack" != truong ] && [ "$pack" != mac-dinh ]; then ./scripts/cai-goi.sh --mat-khau-demo "app/goi/$pack"; fi
