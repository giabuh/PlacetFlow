-- SPDX-License-Identifier: Apache-2.0
-- Flags the process designer reads from the source registry (spec §7.3). Separate columns, so `cot` stays byte-identical
-- for the prompt pin. ca_nhan: the source holds a person's data; the default is the safe side for an organization's own
-- source. cot_nhom_duyet: the columns that name an approving group. Safe to run many times.
ALTER TABLE api.nguon_du_lieu ADD COLUMN IF NOT EXISTS ca_nhan boolean NOT NULL DEFAULT true;
ALTER TABLE api.nguon_du_lieu ADD COLUMN IF NOT EXISTS cot_nhom_duyet text[] NOT NULL DEFAULT '{}';
-- hoc_phan is not here: /sql/*.sql runs before /sql/demo/*.sql, so on a fresh demo that row does not exist yet (demo/003).
UPDATE api.nguon_du_lieu SET ca_nhan = false WHERE view = 'dinh_muc_con_lai';
UPDATE api.nguon_du_lieu SET cot_nhom_duyet = '{nhom_truong_don_vi}' WHERE view = 'can_bo';
NOTIFY pgrst, 'reload schema';
