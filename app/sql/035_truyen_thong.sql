-- SPDX-License-Identifier: Apache-2.0
-- AI Marketing & Facebook Chatbot (spec 2026-12-17, section 3). Service tables only:
-- the BFF accesses them via PostgREST with the app_service role. Safe to run many times.

-- Cấu hình đơn dòng cho kênh truyền thông AI & Facebook (id = true).
CREATE TABLE IF NOT EXISTS api.truyen_thong_cau_hinh (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  che_do text NOT NULL DEFAULT 'sandbox' CHECK (che_do IN ('sandbox', 'facebook')),
  page_id text NOT NULL DEFAULT '',
  page_name text NOT NULL DEFAULT '',
  nguon_slug text NOT NULL DEFAULT '',           -- slug trong api.nguon_ngoai (vd: san_pham, khoa_hoc)
  quy_che_ma text NOT NULL DEFAULT 'quy-che-truyen-thong',
  quy_trinh_duyet text NOT NULL DEFAULT 'duyet-truyen-thong',
  quy_trinh_khach text NOT NULL DEFAULT 'tu-van-khach-hang',
  nguoi_nhan_mac_dinh text NOT NULL DEFAULT 'nv.kinhdoanh',
  giong_van text NOT NULL DEFAULT 'Chuyên nghiệp, rõ ràng, trung thực số liệu, kêu gọi nhắn tin tư vấn.',
  tu_cam jsonb NOT NULL DEFAULT '["cam kết 100%", "rẻ nhất thị trường", "đảm bảo đậu 100%"]'::jsonb,
  mau_tra_loi_cong_khai text NOT NULL DEFAULT 'Cảm ơn anh/chị đã quan tâm! Bên em đã gửi chi tiết thông tin và báo giá qua tin nhắn Messenger cho anh/chị rồi ạ.',
  mau_du_phong text NOT NULL DEFAULT 'Cảm ơn anh/chị đã nhắn tin! Anh/chị vui lòng để lại số điện thoại để chuyên viên tư vấn gửi thông tin chính xác nhất ạ.',
  brief_mau jsonb NOT NULL DEFAULT '[]'::jsonb,  -- 3 nút mẫu nhanh theo gói ngành
  cap_nhat_luc timestamptz NOT NULL DEFAULT now(),
  cap_nhat_boi text
);

-- 1) Bài truyền thông (liên kết Flowable process_instance_id & Hộp đen api.hop_den)
CREATE TABLE IF NOT EXISTS api.bai_truyen_thong (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brief text NOT NULL,
  nguon_slug text NOT NULL DEFAULT '',
  san_pham_ids jsonb NOT NULL DEFAULT '[]'::jsonb,       -- mảng mã / dòng sản phẩm đã chọn từ EKG
  san_pham_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,  -- bản chụp sự thật lúc tạo để kiem-soat đối chiếu
  ban_a text NOT NULL DEFAULT '',
  ban_b text NOT NULL DEFAULT '',
  phuong_an_chon text NOT NULL DEFAULT 'A' CHECK (phuong_an_chon IN ('A', 'B')),
  poster_key text,                                       -- key trên SeaweedFS: truyen-thong/<uuid>.png
  poster_nguon text NOT NULL DEFAULT 'svg' CHECK (poster_nguon IN ('ai', 'svg')),
  poster_sha256 text,
  kiem_soat jsonb NOT NULL DEFAULT '{}'::jsonb,          -- { A: KiemSoatResult, B: KiemSoatResult, soLoiDaChan: number }
  trang_thai text NOT NULL DEFAULT 'nhap'
    CHECK (trang_thai IN ('nhap', 'cho-duyet', 'da-dang', 'tu-choi', 'loi-dang')),
  che_do text NOT NULL DEFAULT 'sandbox' CHECK (che_do IN ('sandbox', 'facebook')),
  process_instance_id text REFERENCES api.requests (process_instance_id),
  hop_den_seq bigint REFERENCES api.hop_den (seq),
  fb_post_id text,
  fb_permalink text,
  loi_dang text,
  tao_boi text NOT NULL,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  dang_luc timestamptz,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bai_truyen_thong_pid ON api.bai_truyen_thong (process_instance_id);
CREATE INDEX IF NOT EXISTS bai_truyen_thong_fb ON api.bai_truyen_thong (fb_post_id) WHERE fb_post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS bai_truyen_thong_luc ON api.bai_truyen_thong (tao_luc DESC);

-- 2) Tương tác Facebook (Bình luận công khai + Hội thoại Messenger, cả thật và Sandbox)
CREATE TABLE IF NOT EXISTS api.tuong_tac_fb (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bai_id uuid REFERENCES api.bai_truyen_thong (id) ON DELETE CASCADE,
  external_id text UNIQUE,                               -- fb comment_id / message_id để chống xử lý trùng
  loai text NOT NULL CHECK (loai IN ('binh-luan', 'messenger')),
  chieu text NOT NULL CHECK (chieu IN ('vao', 'ra')),
  che_do text NOT NULL DEFAULT 'sandbox' CHECK (che_do IN ('sandbox', 'facebook')),
  sender_id text NOT NULL,
  sender_name text NOT NULL DEFAULT '',
  noi_dung text NOT NULL,
  phan_hoi text,
  kiem_soat_ok boolean NOT NULL DEFAULT true,
  canh_bao jsonb NOT NULL DEFAULT '[]'::jsonb,
  da_xu_ly boolean NOT NULL DEFAULT false,
  tao_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tuong_tac_fb_bai ON api.tuong_tac_fb (bai_id, tao_luc DESC);
CREATE INDEX IF NOT EXISTS tuong_tac_fb_sender ON api.tuong_tac_fb (sender_id, tao_luc DESC);

-- 3) Khách hàng (Lead) sinh từ kênh Facebook/Chat -> mở hồ sơ Flowable
CREATE TABLE IF NOT EXISTS api.khach_tu_kenh (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bai_id uuid REFERENCES api.bai_truyen_thong (id) ON DELETE SET NULL,
  tuong_tac_id uuid REFERENCES api.tuong_tac_fb (id) ON DELETE SET NULL,
  sender_id text NOT NULL,
  ho_ten text NOT NULL DEFAULT '',
  sdt text NOT NULL,
  san_pham text NOT NULL DEFAULT '',
  nhu_cau text NOT NULL DEFAULT '',
  che_do text NOT NULL DEFAULT 'sandbox' CHECK (che_do IN ('sandbox', 'facebook')),
  quy_trinh text NOT NULL,
  process_instance_id text REFERENCES api.requests (process_instance_id),
  tao_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS khach_tu_kenh_bai ON api.khach_tu_kenh (bai_id);
CREATE INDEX IF NOT EXISTS khach_tu_kenh_pid ON api.khach_tu_kenh (process_instance_id);

-- Quyền RLS chuẩn PostgREST
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['truyen_thong_cau_hinh', 'bai_truyen_thong', 'tuong_tac_fb', 'khach_tu_kenh'] LOOP
    EXECUTE format('ALTER TABLE api.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS service_all ON api.%I', t);
    EXECUTE format('CREATE POLICY service_all ON api.%I FOR ALL TO app_service USING (true) WITH CHECK (true)', t);
    EXECUTE format('REVOKE ALL ON api.%I FROM PUBLIC, anon, app_user, app_service', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON api.%I TO app_service', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
