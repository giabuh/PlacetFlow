#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Creates or completes .env with random secrets. Existing values are never changed, except the demo-mode keys of --goi.
#   scripts/init-env.sh                     the demo deployment: the sample enterprise and its demo accounts (the default)
#   scripts/init-env.sh --doanh-nghiep      the same, written into .env (DEMO_ORG=doanh-nghiep, realm-doanh-nghiep.json)
#   scripts/init-env.sh --truong            the school demo instead (DEMO_ORG=truong, realm-placetflow.json, its own accounts)
#   scripts/init-env.sh --sach "<Tên đơn vị>"  a clean deployment: no sample data, one administrator (quan.tri), and the
#                                           organization name printed on papers. Adds DEMO_DATA=false,
#                                           KEYCLOAK_REALM_FILE and ORG_NAME; the name may not contain " $ ` or \.
#   scripts/init-env.sh --goi <pack>        which demo scripts/reset-demo.sh installs: "mac-dinh" (the default enterprise
#                                           demo), "truong" (school sample data) or a pack in app/goi/ on a clean
#                                           deployment. Sets DEMO_PACK, DEMO_DATA, KEYCLOAK_REALM_FILE and ORG_NAME,
#                                           replacing their values (none is a secret).
set -euo pipefail
cd "$(dirname "$0")/.."

sach=""
pack=""
doanh=""
truong=""
if [ "${1:-}" = --goi ]; then
  [ $# -eq 2 ] && [[ $2 =~ ^[a-z0-9-]+$ ]] || { echo "usage: scripts/init-env.sh --goi <mac-dinh|truong|pack in app/goi>" >&2; exit 1; }
  pack=$2
elif [ "${1:-}" = --sach ]; then
  [ $# -eq 2 ] || { echo "usage: scripts/init-env.sh --sach \"<organization name>\"" >&2; exit 1; }
  sach=$2
  [ -n "${sach//[[:space:]]/}" ] || { echo "error: the organization name is empty" >&2; exit 1; }
  case $sach in
    *\"* | *\$* | *\`* | *\\*) echo 'error: the organization name may not contain " $ ` or \ (the file is sourced by the scripts)' >&2; exit 1 ;;
  esac
elif [ "${1:-}" = --doanh-nghiep ]; then
  [ $# -eq 1 ] || { echo "usage: scripts/init-env.sh --doanh-nghiep" >&2; exit 1; }
  doanh=1
elif [ "${1:-}" = --truong ]; then
  [ $# -eq 1 ] || { echo "usage: scripts/init-env.sh --truong" >&2; exit 1; }
  truong=1
elif [ $# -gt 0 ]; then
  echo "usage: scripts/init-env.sh [--sach \"<organization name>\" | --doanh-nghiep | --truong | --goi <pack>]" >&2; exit 1
fi

umask 077
[ -e .env ] || novo=1
touch .env
# A file whose last line has no newline would glue the first added value onto it.
if [ -s .env ] && [ -n "$(tail -c1 .env)" ]; then echo >> .env; fi
rand() { head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24; }
get() { grep "^$1=" .env | cut -d= -f2- || true; }
add() { [ -n "$(get "$1")" ] || echo "$1=$2" >> .env; }

# quan.tri gets its own password only in a new .env: Keycloak imports the realm once, so an existing install keeps
# quan.tri on DEMO_USER_PASSWORD, and the scripts fall back to it while QUAN_TRI_PASSWORD is unset.
new_env=""
[ -n "$(get DEMO_USER_PASSWORD)" ] || new_env=1
for name in POSTGRES_PASSWORD AUTHENTICATOR_PASSWORD KEYCLOAK_DB_PASSWORD KEYCLOAK_ADMIN_PASSWORD \
  GATEWAY_CLIENT_SECRET BFF_CLIENT_SECRET DINH_DANH_SECRET USERS_CLIENT_SECRET DEMO_USER_PASSWORD \
  FLOWABLE_DB_PASSWORD FLOWABLE_ADMIN_PASSWORD MATTERMOST_DB_PASSWORD CHAT_CLIENT_SECRET LAKE_DB_PASSWORD; do
  add "$name" "$(rand)"
done
[ -z "$new_env" ] || add QUAN_TRI_PASSWORD "$(rand)"
# Quoted: the value has a space, and the scripts `source` this file.
add FLOWABLE_BASIC_AUTH "\"Basic $(printf 'rest-admin:%s' "$(get FLOWABLE_ADMIN_PASSWORD)" | base64 -w0)\""

# Tier 1 + Tier 2; run the model on the GPU when Docker can use one.
gpu=""
docker info 2>/dev/null | grep -q nvidia && gpu=":app/compose.gpu.yml"
add COMPOSE_FILE "docker-compose.yml:app/compose.yml$gpu"
add PUBLIC_URL http://localhost:9080
# Official plugin catalog (catalog/README.md), a NEW .env only: an administrator who removed the key must not get it back.
if [ -n "${novo:-}" ]; then
  echo 'PLUGIN_TRUSTED_KEYS=338724b62ee33b61:BDbgmpuswtIytOczFyIBGAW2mZNrLzY7diprrDb25c4=' >> .env
  echo 'PLUGIN_CATALOGS=' >> .env
  # No model until somebody picks one: nothing waits and nothing speaks of AI. Above section 3 on purpose, a block turned on
  # there comes later in the file and wins. An older .env keeps the default of the server (ollama).
  { echo '# off: chưa dùng AI. Bỏ dấu # của một khối ở mục 3 bên dưới thì khối đó thay dòng này.'; echo 'LLM_PROVIDER=off'; } >> .env
fi
case "$(get PUBLIC_URL)" in
  *:8000 | *:8000/*)
    echo "warning: .env sets PUBLIC_URL=$(get PUBLIC_URL) (port 8000 is no longer exposed; update PUBLIC_URL to port 9080)" >&2 ;;
esac

if [ -n "$sach" ]; then
  current=$(get DEMO_DATA)
  if [ -n "$current" ] && [ "$current" != false ]; then
    echo "warning: .env already sets DEMO_DATA=$current; the clean-deployment values were not added, the file was left as it is" >&2
  else
    add DEMO_DATA false
    add KEYCLOAK_REALM_FILE ./platform/keycloak/realm-sach.json
    add ORG_NAME "\"$sach\""
  fi
fi

if [ -n "$pack" ]; then
  set_mode() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
  set_mode DEMO_PACK "$pack"
  # A pack decides the demo, so the enterprise sample of --doanh-nghiep does not stay chosen under it.
  sed -i '/^DEMO_ORG=/d' .env
  if [ "$pack" = truong ]; then
    # The enterprise is the default demo, so the school has to be named.
    set_mode DEMO_ORG truong
    set_mode DEMO_DATA true
    set_mode KEYCLOAK_REALM_FILE ./platform/keycloak/realm-placetflow.json
    # The school demo prints its own default name, not the last pack's.
    sed -i '/^ORG_NAME=/d' .env
  elif [ "$pack" = mac-dinh ]; then
    # The default enterprise demo: the way back from the school demo or a pack.
    set_mode DEMO_ORG doanh-nghiep
    set_mode DEMO_DATA true
    set_mode KEYCLOAK_REALM_FILE ./platform/keycloak/realm-doanh-nghiep.json
    sed -i '/^ORG_NAME=/d' .env
  else
    set_mode DEMO_DATA false
    set_mode KEYCLOAK_REALM_FILE ./platform/keycloak/realm-sach.json
    # A clean deployment refuses to start without a name; goi.test.ts keeps it free of " $ ` \ and |.
    org=$(jq -r '.orgName // empty' "app/goi/$pack/goi.json" | tr -d '\r')
    [ -n "$org" ] || { echo "error: app/goi/$pack/goi.json has no orgName" >&2; exit 1; }
    set_mode ORG_NAME "\"$org\""
  fi
fi

# A sample organization written into .env. add never changes a value, so a .env that already chose another demo or a
# clean install is left alone, loudly.
demo_org() {
  if [ "$(get DEMO_DATA)" = false ] || { [ -n "$(get DEMO_ORG)" ] && [ "$(get DEMO_ORG)" != "$1" ]; } \
     || { [ -n "$(get KEYCLOAK_REALM_FILE)" ] && [ "$(get KEYCLOAK_REALM_FILE)" != "$2" ]; }; then
    echo "warning: .env already sets another deployment mode; the $1 values were not added, the file was left as it is" >&2
  else
    add DEMO_ORG "$1"
    add KEYCLOAK_REALM_FILE "$2"
  fi
}
if [ -n "$doanh" ]; then demo_org doanh-nghiep ./platform/keycloak/realm-doanh-nghiep.json; fi
if [ -n "$truong" ]; then demo_org truong ./platform/keycloak/realm-placetflow.json; fi

# The AI choices of .env.example (section 3, all commented out), so a new .env shows how to pick a model. Skipped once
# the file has them or an administrator already named a provider.
if [ -f .env.example ] && ! grep -q '^# === 3\. AI' .env && { [ -n "${novo:-}" ] || [ -z "$(get LLM_PROVIDER)" ]; }; then
  { echo; sed -n '/^# === 3\. AI/,/^# === 4\./p' .env.example | sed '$d'; } >> .env
fi

echo ".env ready"
echo "Next: run ./scripts/up.sh. AI is off in a new .env; to use it, pick one block (A, B or C) in section 3 of .env first"
