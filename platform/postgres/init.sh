#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Runs once on an empty data volume. Creates the databases and roles for Tier 1.
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v authenticator_pw="$AUTHENTICATOR_PASSWORD" \
  -v keycloak_pw="$KEYCLOAK_DB_PASSWORD" \
  -v flowable_pw="$FLOWABLE_DB_PASSWORD" <<'SQL'
CREATE ROLE keycloak LOGIN PASSWORD :'keycloak_pw';
CREATE DATABASE keycloak OWNER keycloak;
CREATE ROLE flowable LOGIN PASSWORD :'flowable_pw';
CREATE DATABASE flowable OWNER flowable;

-- PostgREST: logs in as authenticator, then switches to the role named in the JWT.
CREATE ROLE authenticator LOGIN NOINHERIT PASSWORD :'authenticator_pw';
CREATE ROLE anon NOLOGIN;
CREATE ROLE app_user NOLOGIN;
CREATE ROLE app_service NOLOGIN;
GRANT anon, app_user, app_service TO authenticator;

CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA api;
GRANT USAGE ON SCHEMA api TO anon, app_user, app_service;
-- Tables added later by apps get row-level security; app_user gets access by default.
ALTER DEFAULT PRIVILEGES IN SCHEMA api GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA api GRANT USAGE ON SEQUENCES TO app_user;
SQL
