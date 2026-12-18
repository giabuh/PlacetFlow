-- SPDX-License-Identifier: Apache-2.0
-- Migration 039: Staff takeover of Messenger conversations (one holder per customer, fair assignment,
-- claim/transfer requests) and automatic customer nurture schedule (follow-up until close or opt-out).
-- Safe to run repeatedly (idempotent).

-- 1) Assignment knobs on the channel config
ALTER TABLE api.truyen_thong_cau_hinh
  ADD COLUMN IF NOT EXISTS gioi_han_khach int NOT NULL DEFAULT 5 CHECK (gioi_han_khach BETWEEN 1 AND 50),
  ADD COLUMN IF NOT EXISTS phut_tu_tra_ve int NOT NULL DEFAULT 30 CHECK (phut_tu_tra_ve BETWEEN 5 AND 720),
  ADD COLUMN IF NOT EXISTS bat_cham_soc boolean NOT NULL DEFAULT true;

-- 2) One conversation state row per Messenger customer (sender_id)
CREATE TABLE IF NOT EXISTS api.hoi_thoai (
  sender_id text PRIMARY KEY CHECK (length(sender_id) BETWEEN 1 AND 120),
  ho_ten text NOT NULL DEFAULT '',
  bai_id uuid REFERENCES api.bai_truyen_thong (id) ON DELETE SET NULL,
  san_pham text NOT NULL DEFAULT '',
  chi_nhanh text NOT NULL DEFAULT '',
  che_do text NOT NULL DEFAULT 'sandbox' CHECK (che_do IN ('sandbox', 'facebook')),
  trang_thai text NOT NULL DEFAULT 'tu-dong' CHECK (trang_thai IN ('tu-dong', 'cho-nguoi', 'nhan-vien', 'da-chot')),
  nguoi_giu text NOT NULL DEFAULT '',
  ly_do_cho text NOT NULL DEFAULT '',
  giao_luc timestamptz,
  khach_nhan_cuoi timestamptz,
  nv_tra_loi_cuoi timestamptz,
  nhan_tu_app_fb boolean NOT NULL DEFAULT false,
  xin_nhan_boi text NOT NULL DEFAULT '',
  dong_y_uu_dai boolean NOT NULL DEFAULT false,
  uu_dai_token text NOT NULL DEFAULT '',
  tu_choi_cham_soc boolean NOT NULL DEFAULT false,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hoi_thoai_trang_thai ON api.hoi_thoai (trang_thai, cap_nhat_luc DESC);
CREATE INDEX IF NOT EXISTS hoi_thoai_nguoi_giu ON api.hoi_thoai (nguoi_giu) WHERE nguoi_giu <> '';

-- 3) Consultant availability ("Sẵn sàng nhận khách" / "Tạm nghỉ")
CREATE TABLE IF NOT EXISTS api.tu_van_vien (
  username text PRIMARY KEY CHECK (length(username) BETWEEN 1 AND 80),
  san_sang boolean NOT NULL DEFAULT false,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);

-- 4) Nurture schedule steps per customer
CREATE TABLE IF NOT EXISTS api.cham_soc_buoc (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id text NOT NULL REFERENCES api.hoi_thoai (sender_id) ON DELETE CASCADE,
  buoc int NOT NULL CHECK (buoc BETWEEN 1 AND 20),
  loai text NOT NULL CHECK (loai IN ('messenger', 'uu-dai', 'goi-dien')),
  tieu_de text NOT NULL DEFAULT '',
  noi_dung text NOT NULL DEFAULT '',
  gui_luc timestamptz NOT NULL,
  trang_thai text NOT NULL DEFAULT 'cho' CHECK (trang_thai IN ('cho', 'da-gui', 'viec', 'bo-qua', 'loi', 'tam-dung')),
  ket_qua text NOT NULL DEFAULT '',
  nguoi_phu_trach text NOT NULL DEFAULT '',
  tao_luc timestamptz NOT NULL DEFAULT now(),
  xu_ly_luc timestamptz
);
CREATE INDEX IF NOT EXISTS cham_soc_buoc_den_han ON api.cham_soc_buoc (trang_thai, gui_luc);
CREATE INDEX IF NOT EXISTS cham_soc_buoc_sender ON api.cham_soc_buoc (sender_id, buoc);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['hoi_thoai', 'tu_van_vien', 'cham_soc_buoc'] LOOP
    EXECUTE format('ALTER TABLE api.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS service_all ON api.%I', t);
    EXECUTE format('CREATE POLICY service_all ON api.%I FOR ALL TO app_service USING (true) WITH CHECK (true)', t);
    EXECUTE format('REVOKE ALL ON api.%I FROM PUBLIC, anon, app_user, app_service', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON api.%I TO app_service', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
