#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# End-to-end check of the community hub against the running core stack (never touches Cloudflare). Run by the maintainer, with:
#   - the core stack up (docker compose, gateway :9080) and ./.env of that checkout readable;
#   - `wrangler dev` of this hub on 0.0.0.0:8787 with the seed loaded (hub/scripts/seed.mjs).
# It points the core at the hub catalog and trusts the hub key through ./.env (restored on exit), then checks that mst-check is listed
# and previews without problems, and that the seeded pack zip passes the core's pack preview. Local only.
# Usage: CORE_DIR=/path/to/running/core-checkout hub/scripts/e2e-core.sh
set -euo pipefail
jq() { command jq "$@" | tr -d '\r'; }
CORE=${CORE_DIR:?đặt CORE_DIR là thư mục lõi đang chạy}
HUB=${HUB_URL:-http://localhost:8787}
cd "$CORE"
export COMPOSE_PATH_SEPARATOR=:
die() { echo "LỖI: $*" >&2; exit 1; }
[ -f .env ] || die "thiếu $CORE/.env."
set -a; . ./.env; set +a
PUB=${PLACETFLOW_URL:-http://localhost:9080}
APP=$PUB/api
ADMIN_USER=${E2E_ADMIN_USER:-qt.hethong}
# The pack preview needs quan-tri-he-thong, ban-giam-doc and quan-tri-quy-trinh at once (app/server/goi/routes.js NEEDS). In the demo realms
# only `admin` has them (a composite role); a clean stack (--sach) uses quan.tri instead: set E2E_PACK_USER and E2E_PACK_PASSWORD.
PACK_USER=${E2E_PACK_USER:-admin}
PACK_PASS=${E2E_PACK_PASSWORD:-$DEMO_USER_PASSWORD}
TMP=$(mktemp -d)
ENV_BAK=$TMP/env.bak
CODE=; BODY=
cp .env "$ENV_BAK"
OVERRIDE=
COMPOSE_ORIG=${COMPOSE_FILE:-docker-compose.yml:app/compose.yml}

token() { # USER PASSWORD
  curl -sf "$PUB/auth/realms/placetflow/protocol/openid-connect/token" -d grant_type=password -d client_id=placetflow-web \
    -d "username=$1" --data-urlencode "password=$2" | jq -r '.access_token // empty'
}
req() { # TOKEN METHOD PATH [json]
  local out
  out=$(curl -s -w '\n%{http_code}' -X "$2" -H "Authorization: Bearer $1" ${4:+-H 'Content-Type: application/json' --data-binary "$4"} "$APP$3") || die "không gọi được $2 $3."
  CODE=${out##*$'\n'}; BODY=${out%$'\n'*}
}
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (cần $2, nhận được $3)" >&2; echo "     phản hồi: ${BODY:0:300}" >&2; exit 1; fi; }
# Keeps the .env COMPOSE_FILE (the app service lives in app/compose.yml) and appends the scratch override when there is one.
recreate_app() { COMPOSE_FILE="$COMPOSE_ORIG${OVERRIDE:+:$OVERRIDE}" docker compose up -d --wait --force-recreate app >/dev/null; }
cleanup() {
  local rc=$?
  trap - EXIT; set +e
  OVERRIDE= # the real container must not keep the scratch extra_hosts
  if cp "$ENV_BAK" .env && recreate_app 2>/dev/null; then rm -rf "$TMP"
  else echo "CẢNH BÁO: chưa khôi phục được .env hoặc dựng lại app; bản sao lưu .env nằm ở $ENV_BAK (giữ nguyên), kiểm tra $CORE/.env." >&2; [ "$rc" = 0 ] && rc=1; fi
  [ "$rc" = 0 ] && echo "Mọi kiểm tra kho cộng đồng đều đạt" || echo "Kho cộng đồng: có bước không đạt" >&2
  exit "$rc"
}
trap cleanup EXIT
trap "exit 130" INT
trap "exit 143" TERM

# --- 1. The hub answers, and its key is the one it serves at /api/trust.
curl -sf "$HUB/api/trust" > "$TMP/trust.json" || die "hub không trả lời ở $HUB (chạy wrangler dev --ip 0.0.0.0)."
KEYLINE=$(jq -r '.keyId + ":" + .publicKey' "$TMP/trust.json")
[ "${KEYLINE#:}" != "$KEYLINE" ] && die "hub chưa có khóa ký."

# --- 2. Point the core at the hub; host.docker.internal needs host-gateway on Linux.
HOSTPORT=${HUB#http://}
set_env() { grep -v "^$1=" .env > "$TMP/env.new" || true; echo "$1=$2" >> "$TMP/env.new"; cp "$TMP/env.new" .env; }
set_env PLUGIN_CATALOGS "http://host.docker.internal:${HOSTPORT##*:}/catalog/index.json"
set_env PLUGIN_CATALOG_HTTP_HOSTS host.docker.internal
set_env PLUGIN_TRUSTED_KEYS "${PLUGIN_TRUSTED_KEYS:+$PLUGIN_TRUSTED_KEYS,}$KEYLINE"
OVERRIDE=$TMP/hosts.yml
printf 'services:\n  app:\n    extra_hosts: ["host.docker.internal:host-gateway"]\n' > "$OVERRIDE"
recreate_app || die "không dựng lại được app."

SYS=$(token "$ADMIN_USER" "$DEMO_USER_PASSWORD") && [ -n "$SYS" ] || die "không đăng nhập được $ADMIN_USER."
for i in $(seq 30); do req "$SYS" GET /admin/plugins && [ "$CODE" = 200 ] && break; [ "$i" = 30 ] && die "app không trả lời."; sleep 2; SYS=$(token "$ADMIN_USER" "$DEMO_USER_PASSWORD"); done

# --- 3. The hub catalog is read (signature accepted) and mst-check is installable.
req "$SYS" POST /admin/plugins/catalog/refresh '{}'; check "làm mới danh mục: HTTP" 200 "$CODE"
CAT=http://host.docker.internal:${HOSTPORT##*:}/catalog/index.json
check "danh mục hub không báo lỗi" none "$(jq -r --arg u "$CAT" '[.catalogs[] | select(.url==$u)][0].error // "none"' <<<"$BODY")"
req "$SYS" GET /admin/plugins/catalog; check "đọc danh mục: HTTP" 200 "$CODE"
check "mst-check có trong danh mục hub" 1 "$(jq --arg u "$CAT" '[.entries[] | select(.id=="mst-check" and .catalog.url==$u)] | length' <<<"$BODY")"
VER=$(jq -r --arg u "$CAT" '[.entries[] | select(.id=="mst-check" and .catalog.url==$u)][0].version' <<<"$BODY")
req "$SYS" POST /admin/plugins/catalog/preview "$(jq -nc --arg u "$CAT" --arg v "$VER" '{id:"mst-check",version:$v,catalog:$u}')"; check "xem trước mst-check: HTTP" 200 "$CODE"
check "xem trước không có lỗi" 0 "$(jq '.problems | length' <<<"$BODY")"

# --- 4. The pack zip from the hub passes the core's pack preview.
curl -sf -o "$TMP/pack.zip" "$HUB/api/packs/doanh-nghiep-thuong-mai/1.0.0/download" || die "không tải được gói từ hub."
mkdir "$TMP/pack" && unzip -q "$TMP/pack.zip" -d "$TMP/pack"
node -e '
  const fs = require("node:fs"), dir = process.argv[1]
  const files = fs.readdirSync(dir).map((name) => ({ name, content: fs.readFileSync(dir + "/" + name, "utf8") }))
  fs.writeFileSync(process.argv[2], JSON.stringify({ files }))' "$TMP/pack" "$TMP/pack.json"
PK=$(token "$PACK_USER" "$PACK_PASS") && [ -n "$PK" ] || die "không đăng nhập được $PACK_USER (đặt E2E_PACK_USER / E2E_PACK_PASSWORD)."
req "$PK" POST /admin/goi/xem-truoc "$(cat "$TMP/pack.json")"; check "xem trước gói: HTTP" 200 "$CODE"
check "gói hợp lệ (ok)" true "$(jq -r '.ok' <<<"$BODY")"
