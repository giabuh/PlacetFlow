-- SPDX-License-Identifier: Apache-2.0
-- The telephone number of the demo school, which the public pages show to somebody without an account. Local numbers there do not begin with 0,
-- so nobody should have it. Settings somebody saved on the screen are kept, also an emptied number. Safe to run many times.

INSERT INTO api.cau_hinh (id, dien_thoai) VALUES (true, '0236 000 0000')
ON CONFLICT (id) DO UPDATE SET dien_thoai = excluded.dien_thoai WHERE api.cau_hinh.cap_nhat_luc IS NULL;
