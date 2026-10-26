#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Creates or completes .env with random secrets. Existing values are never changed.
set -euo pipefail
cd "$(dirname "$0")/.."

umask 077
touch .env
rand() { head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24; }
get() { grep "^$1=" .env | cut -d= -f2- || true; }
add() { [ -n "$(get "$1")" ] || echo "$1=$2" >> .env; }

for name in POSTGRES_PASSWORD AUTHENTICATOR_PASSWORD KEYCLOAK_DB_PASSWORD KEYCLOAK_ADMIN_PASSWORD \
  GATEWAY_CLIENT_SECRET BFF_CLIENT_SECRET AGENT_CLIENT_SECRET DEMO_USER_PASSWORD \
  FLOWABLE_DB_PASSWORD FLOWABLE_ADMIN_PASSWORD; do
  add "$name" "$(rand)"
done
# Quoted: the value has a space, and the scripts `source` this file.
add FLOWABLE_BASIC_AUTH "\"Basic $(printf 'rest-admin:%s' "$(get FLOWABLE_ADMIN_PASSWORD)" | base64 -w0)\""

# Tier 1 + Tier 2; run the model on the GPU when Docker can use one.
gpu=""
docker info 2>/dev/null | grep -q nvidia && gpu=":app/compose.gpu.yml"
add COMPOSE_FILE "docker-compose.yml:app/compose.yml$gpu"

echo ".env ready"
