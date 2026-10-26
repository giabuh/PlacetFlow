#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Generates .env with random secrets. Never overwrites an existing .env.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env ]; then
  echo ".env already exists, leaving it unchanged." >&2
  exit 0
fi

rand() { head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24; }
flowable_pw=$(rand)

umask 077
cat > .env <<EOF
POSTGRES_PASSWORD=$(rand)
AUTHENTICATOR_PASSWORD=$(rand)
KEYCLOAK_DB_PASSWORD=$(rand)
KEYCLOAK_ADMIN_PASSWORD=$(rand)
GATEWAY_CLIENT_SECRET=$(rand)
DEMO_USER_PASSWORD=$(rand)
FLOWABLE_DB_PASSWORD=$(rand)
FLOWABLE_ADMIN_PASSWORD=$flowable_pw
FLOWABLE_BASIC_AUTH=Basic $(printf 'rest-admin:%s' "$flowable_pw" | base64 -w0)
EOF
echo "Wrote .env"
