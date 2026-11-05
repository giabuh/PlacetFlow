#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Creates or completes .env with random secrets. Existing values are never changed.
#   scripts/init-env.sh                     the demo deployment (school sample data and demo accounts)
#   scripts/init-env.sh --sach "<Tên đơn vị>"  a clean deployment: no sample data, one administrator (quan.tri), and the
#                                           organization name printed on papers. Adds DEMO_DATA=false,
#                                           KEYCLOAK_REALM_FILE and ORG_NAME; the name may not contain " $ ` or \.
set -euo pipefail
cd "$(dirname "$0")/.."

sach=""
if [ "${1:-}" = --sach ]; then
  [ $# -eq 2 ] || { echo "usage: scripts/init-env.sh --sach \"<organization name>\"" >&2; exit 1; }
  sach=$2
  [ -n "${sach//[[:space:]]/}" ] || { echo "error: the organization name is empty" >&2; exit 1; }
  case $sach in
    *\"* | *\$* | *\`* | *\\*) echo 'error: the organization name may not contain " $ ` or \ (the file is sourced by the scripts)' >&2; exit 1 ;;
  esac
elif [ $# -gt 0 ]; then
  echo "usage: scripts/init-env.sh [--sach \"<organization name>\"]" >&2; exit 1
fi

umask 077
touch .env
# A file whose last line has no newline would glue the first added value onto it.
if [ -s .env ] && [ -n "$(tail -c1 .env)" ]; then echo >> .env; fi
rand() { head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24; }
get() { grep "^$1=" .env | cut -d= -f2- || true; }
add() { [ -n "$(get "$1")" ] || echo "$1=$2" >> .env; }

for name in POSTGRES_PASSWORD AUTHENTICATOR_PASSWORD KEYCLOAK_DB_PASSWORD KEYCLOAK_ADMIN_PASSWORD \
  GATEWAY_CLIENT_SECRET BFF_CLIENT_SECRET USERS_CLIENT_SECRET DEMO_USER_PASSWORD \
  FLOWABLE_DB_PASSWORD FLOWABLE_ADMIN_PASSWORD MATTERMOST_DB_PASSWORD CHAT_CLIENT_SECRET; do
  add "$name" "$(rand)"
done
# Quoted: the value has a space, and the scripts `source` this file.
add FLOWABLE_BASIC_AUTH "\"Basic $(printf 'rest-admin:%s' "$(get FLOWABLE_ADMIN_PASSWORD)" | base64 -w0)\""

# Tier 1 + Tier 2; run the model on the GPU when Docker can use one.
gpu=""
docker info 2>/dev/null | grep -q nvidia && gpu=":app/compose.gpu.yml"
add COMPOSE_FILE "docker-compose.yml:app/compose.yml$gpu"
add PUBLIC_URL http://localhost:9080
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

echo ".env ready"
