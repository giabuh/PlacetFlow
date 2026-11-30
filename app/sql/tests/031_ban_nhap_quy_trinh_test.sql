-- SPDX-License-Identifier: Apache-2.0
-- The process drafts (031_ban_nhap_quy_trinh.sql): people cannot touch the table; the service reads and writes it.
-- Everything is undone by the ROLLBACK.
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  INSERT INTO api.ban_nhap_quy_trinh (owner, ten, noi_dung) VALUES ('t-qt', 'Mua sắm', '{"spec": {}, "parts": {}}');
  ASSERT (SELECT ten FROM api.ban_nhap_quy_trinh WHERE owner = 't-qt') = 'Mua sắm', 'the service reads back what it wrote';
  UPDATE api.ban_nhap_quy_trinh SET ten = 'Mua sắm 2' WHERE owner = 't-qt';
  DELETE FROM api.ban_nhap_quy_trinh WHERE owner = 't-qt';
  ASSERT NOT EXISTS (SELECT 1 FROM api.ban_nhap_quy_trinh WHERE owner = 't-qt'), 'the service deletes';
END $$;

SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.ban_nhap_quy_trinh; ASSERT false, 'app_user reads';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.ban_nhap_quy_trinh; ASSERT false, 'anon reads';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
