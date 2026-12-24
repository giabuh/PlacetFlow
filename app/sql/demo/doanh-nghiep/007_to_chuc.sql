-- SPDX-License-Identifier: Apache-2.0
-- The telephone number of the demo company, which the public pages show to somebody without an account. Local numbers there do not begin with 0,
-- so nobody should have it. Settings somebody saved on the screen are kept, also an emptied number. Safe to run many times.
-- in_quoc_hieu: a row decides about the national header, and a company's own papers go without it (NATIONAL_HEADER, server/org/config.ts).

INSERT INTO api.cau_hinh (id, in_quoc_hieu, dien_thoai) VALUES (true, false, '0236 000 0000')
ON CONFLICT (id) DO UPDATE SET dien_thoai = excluded.dien_thoai WHERE api.cau_hinh.cap_nhat_luc IS NULL;
