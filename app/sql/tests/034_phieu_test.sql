-- SPDX-License-Identifier: Apache-2.0
-- Public services: numbering, one active ticket per identity, the remote cap, the sweep of pending rows, the priority
-- mark in the ledger and the retention function. Concurrency is exercised by scripts/thu-dich-vu.mts (20 parallel takes).
BEGIN;
DO $$
DECLARE
  r jsonb;
  n int;
  ev api.document_events;
BEGIN
  r := api.cap_phieu('{"ma":"zz-thu","tien_to":"Z","dinh_danh_bam":"bam-1","nguon":"tu-xa","tran":2,"ma_xem":"xem-1"}');
  ASSERT r ->> 'ket' = 'moi' AND (r ->> 'so')::int = 1 AND r ->> 'ma_xem' = 'xem-1', 'first number is 1';
  UPDATE api.phieu_so SET process_instance_id = 'pi-1' WHERE ma_xem = 'xem-1';

  r := api.cap_phieu('{"ma":"zz-thu","tien_to":"Z","dinh_danh_bam":"bam-1","nguon":"tai-cho","tran":2,"ma_xem":"xem-x"}');
  ASSERT r ->> 'ket' = 'trung' AND r ->> 'ma_xem' = 'xem-1' AND (r ->> 'so')::int = 1, 'same identity gets the existing ticket';
  ASSERT (SELECT count(*) FROM api.phieu_so WHERE ma = 'zz-thu') = 1, 'no second row for the same identity';

  r := api.cap_phieu('{"ma":"zz-thu","tien_to":"Z","dinh_danh_bam":"bam-2","nguon":"tu-xa","tran":2,"ma_xem":"xem-2"}');
  ASSERT r ->> 'ket' = 'moi' AND (r ->> 'so')::int = 2, 'second number is 2';
  UPDATE api.phieu_so SET process_instance_id = 'pi-2' WHERE ma_xem = 'xem-2';

  r := api.cap_phieu('{"ma":"zz-thu","tien_to":"Z","dinh_danh_bam":"bam-3","nguon":"tu-xa","tran":2,"ma_xem":"xem-3"}');
  ASSERT r ->> 'ket' = 'het-so', 'the remote cap refuses the third remote number';
  r := api.cap_phieu('{"ma":"zz-thu","tien_to":"Z","dinh_danh_bam":"bam-3","nguon":"tai-cho","tran":2,"ma_xem":"xem-3"}');
  ASSERT r ->> 'ket' = 'moi' AND (r ->> 'so')::int = 3, 'the cap does not bind on-site numbers';
  ASSERT api.phieu_tu_xa('{"ma":"zz-thu"}') = 2, 'two remote numbers counted';

  UPDATE api.phieu_so SET ket_qua = 'huy', dong_luc = now() WHERE ma_xem = 'xem-1';
  ASSERT api.phieu_tu_xa('{"ma":"zz-thu"}') = 1, 'a cancelled number does not count against the cap';
  r := api.cap_phieu('{"ma":"zz-thu","tien_to":"Z","dinh_danh_bam":"bam-1","nguon":"tu-xa","tran":2,"ma_xem":"xem-4"}');
  ASSERT r ->> 'ket' = 'moi' AND (r ->> 'so')::int = 4, 'after cancelling, the same identity takes a new number and numbers never repeat';

  -- xem-3 and xem-4 have no instance yet. Old pending rows are swept by the next issue; fresh ones and started ones are not.
  UPDATE api.phieu_so SET tao_luc = now() - interval '3 minutes' WHERE ma_xem = 'xem-3';
  r := api.cap_phieu('{"ma":"zz-thu","tien_to":"Z","dinh_danh_bam":"bam-3","nguon":"tai-cho","tran":2,"ma_xem":"xem-5"}');
  ASSERT r ->> 'ket' = 'moi', 'a pending row older than 2 minutes no longer blocks its identity';
  ASSERT NOT EXISTS (SELECT 1 FROM api.phieu_so WHERE ma_xem = 'xem-3'), 'the old pending row is gone';
  ASSERT EXISTS (SELECT 1 FROM api.phieu_so WHERE ma_xem = 'xem-4') AND EXISTS (SELECT 1 FROM api.phieu_so WHERE ma_xem = 'xem-2'), 'fresh pending and started rows stay';

  r := api.cap_phieu('{"ma":"zz-khac","tien_to":"K","dinh_danh_bam":"bam-1","nguon":"tu-xa","tran":5,"ma_xem":"xem-k1"}');
  ASSERT r ->> 'ket' = 'moi' AND (r ->> 'so')::int = 1, 'another service numbers from 1 and has its own identity space';

  BEGIN
    PERFORM api.cap_phieu('{"ma":"zz-thu","tien_to":"Z","nguon":"tu-xa","tran":2,"ma_xem":"xem-9"}');
    ASSERT false, 'a missing identity must raise';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;

  SELECT count(*) INTO n FROM api.document_events WHERE kind = 'uu-tien';
  PERFORM api.ghi_uu_tien('{"so_phieu":"Z-002","nguoi":"can-bo-1","ly_do":"khuyet-tat"}');
  SELECT * INTO ev FROM api.document_events WHERE kind = 'uu-tien' ORDER BY seq DESC LIMIT 1;
  ASSERT (SELECT count(*) FROM api.document_events WHERE kind = 'uu-tien') = n + 1, 'one ledger event';
  ASSERT (api.verify_ledger()->>'ok')::bool, 'the chain stays intact after a priority mark';
  ASSERT ev.document_id IS NULL AND ev.actor = 'can-bo-1' AND ev.reason LIKE 'uu-tien|Z-002|%|khuyet-tat', 'the event names the number, the day and the reason';
  BEGIN
    PERFORM api.ghi_uu_tien('{"so_phieu":"Z-002","nguoi":"can-bo-1","ly_do":"  "}');
    ASSERT false, 'an empty reason must raise';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM api.ghi_uu_tien('{"so_phieu":"Z-002","nguoi":"can-bo-1","ly_do":"Người khuyết tật"}');
    ASSERT false, 'a free-text reason must raise';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;

  INSERT INTO api.requests (owner, process_instance_id, process_key, title) VALUES ('zz-nguoi', 'pi-2', 'zz-thu', 'zz');
  INSERT INTO api.plugin (id, version, manifest, installed_by) VALUES ('zz-cm', '1.0.0', '{}', 'zz');
  INSERT INTO api.plugin_run (plugin_id, version, job_id, process_instance_id, outcome) VALUES ('zz-cm', '1.0.0', 'j1', 'pi-2', 'done');
  PERFORM api.xoa_luu_tru('{"process_instance_id":"pi-2"}');
  ASSERT NOT EXISTS (SELECT 1 FROM api.requests WHERE process_instance_id = 'pi-2'), 'the request row is deleted';
  ASSERT NOT EXISTS (SELECT 1 FROM api.plugin_run WHERE process_instance_id = 'pi-2'), 'the plugin runs are deleted';
  ASSERT (SELECT dinh_danh_bam IS NULL AND ma_xem IS NULL AND so = 2 FROM api.phieu_so WHERE process_instance_id = 'pi-2'), 'the ticket keeps its number and loses hash and token';
END $$;

-- Only the service role reaches the table, and it cannot insert past the function.
SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM api.phieu_so WHERE ma = 'zz-thu') > 0, 'the service reads tickets';
  BEGIN
    INSERT INTO api.phieu_so (ma, ngay, so, tien_to, nguon) VALUES ('zz-thu', current_date, 99, 'Z', 'tai-cho');
    ASSERT false, 'the service must not insert directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN
    PERFORM 1 FROM api.phieu_so LIMIT 1;
    ASSERT false, 'a signed-in person must not read tickets';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
ROLLBACK;
