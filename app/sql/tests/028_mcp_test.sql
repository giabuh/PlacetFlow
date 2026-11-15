-- SPDX-License-Identifier: Apache-2.0
-- The log channel 'mcp' (028_mcp.sql): the service can write a tool call to the assistant's log; an unknown channel still fails.
-- Everything is undone by the ROLLBACK.
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  PERFORM api.tro_ly_ghi('{"username": "t-mcp", "roles": [], "kenh": "mcp", "cau_hoi": "tool", "cach": "luat", "ket_qua": "tra-loi"}');
  ASSERT (SELECT count(*) FROM api.tro_ly_nhat_ky WHERE username = 't-mcp' AND kenh = 'mcp') = 1, 'an mcp row is written';
  BEGIN PERFORM api.tro_ly_ghi('{"username": "t-x", "roles": [], "kenh": "x", "cau_hoi": "x", "cach": "ai", "ket_qua": "tra-loi"}');
    ASSERT false, 'kenh x'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
ROLLBACK;
