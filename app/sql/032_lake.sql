-- SPDX-License-Identifier: Apache-2.0
-- The read-only role of the lakehouse job (platform/lake/): it reads the closed history tables and nothing else. It may log in only
-- once the migration runs with LAKE_DB_PASSWORD set (app-migrate passes it on); without it the role stays NOLOGIN. Safe to run many times.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lake_reader') THEN
    -- BYPASSRLS: the ledger tables carry row-level security written for people, and the job reads whole tables.
    CREATE ROLE lake_reader NOLOGIN BYPASSRLS;
  END IF;
END $$;
ALTER ROLE lake_reader SET default_transaction_read_only = on;

GRANT USAGE ON SCHEMA api, tai_chinh TO lake_reader;
GRANT SELECT ON tai_chinh.so_chi_cu, api.documents, api.document_events TO lake_reader;

\getenv lake_pw LAKE_DB_PASSWORD
\if :{?lake_pw}
  SELECT :'lake_pw' <> '' AS lake_pw_set \gset
\else
  \set lake_pw_set false
\endif
\if :lake_pw_set
  ALTER ROLE lake_reader LOGIN PASSWORD :'lake_pw';
\endif
