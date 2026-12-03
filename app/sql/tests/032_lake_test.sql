-- SPDX-License-Identifier: Apache-2.0
-- The lake job's role (032_lake.sql): it reads the history tables and cannot write or read anything else.
-- Everything is undone by the ROLLBACK.
BEGIN;
DO $$ BEGIN
  ASSERT (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'lake_reader'), 'reads whole tables despite row-level security';
  ASSERT NOT has_table_privilege('lake_reader', 'api.documents', 'INSERT'), 'no write on documents';
  ASSERT NOT has_table_privilege('lake_reader', 'tai_chinh.so_chi_cu', 'UPDATE'), 'no write on the spending ledger';
  ASSERT has_table_privilege('lake_reader', 'api.document_events', 'SELECT');
  ASSERT NOT has_table_privilege('lake_reader', 'api.tro_ly_nhat_ky', 'SELECT'), 'the assistant log is not lake data';
END $$;

SET LOCAL ROLE lake_reader;
DO $$ BEGIN
  PERFORM count(*) FROM tai_chinh.so_chi_cu;
  PERFORM count(*) FROM api.documents;
  BEGIN DELETE FROM tai_chinh.so_chi_cu; ASSERT false, 'lake_reader deletes';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
