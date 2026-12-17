-- SPDX-License-Identifier: Apache-2.0
-- AI Marketing & Messenger Bot Phase 2 (Nhóm 1):
-- Platform AI Skills, Messenger UX knobs (typing/image/quick-replies/memory),
-- Lead Funnel tracking, Follow-up counter & Smart Consultant Distribution.
-- Safe to run repeatedly (idempotent).

-- 1) Mở rộng cấu hình điều khiển Bot & Chia Lead thông minh
ALTER TABLE api.truyen_thong_cau_hinh
  ADD COLUMN IF NOT EXISTS bat_typing boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS bat_gui_anh_bot boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS bat_quick_replies boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS so_tin_nho int NOT NULL DEFAULT 8 CHECK (so_tin_nho BETWEEN 0 AND 20),
  ADD COLUMN IF NOT EXISTS che_do_chia_lead text NOT NULL DEFAULT 'can-bang'
    CHECK (che_do_chia_lead IN ('mac-dinh', 'can-bang', 'xoay-vong')),
  ADD COLUMN IF NOT EXISTS danh_sach_tu_van jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 2) Mở rộng bảng khách từ kênh cho phễu bám đuôi & phân phối nhân viên
ALTER TABLE api.khach_tu_kenh
  ALTER COLUMN sdt SET DEFAULT '',
  ALTER COLUMN quy_trinh SET DEFAULT '',
  ADD COLUMN IF NOT EXISTS giai_doan text NOT NULL DEFAULT 'da-mo-ho-so'
    CHECK (giai_doan IN ('moi-hoi', 'da-bao-gia', 'cho-sdt', 'da-mo-ho-so', 'da-chot', 'ngung')),
  ADD COLUMN IF NOT EXISTS nguoi_phu_trach text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS chi_nhanh text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS so_lan_bam_duoi int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lan_tuong_tac_cuoi timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS ghi_chu_nho text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS khach_tu_kenh_sender ON api.khach_tu_kenh (sender_id, lan_tuong_tac_cuoi DESC);
CREATE INDEX IF NOT EXISTS khach_tu_kenh_giai_doan ON api.khach_tu_kenh (giai_doan, lan_tuong_tac_cuoi DESC);
CREATE INDEX IF NOT EXISTS khach_tu_kenh_phu_trach ON api.khach_tu_kenh (nguoi_phu_trach) WHERE nguoi_phu_trach <> '';

-- 3) Kho Skill AI viết bài theo từng nền tảng (Facebook, TikTok, Zalo OA...)
CREATE TABLE IF NOT EXISTS api.truyen_thong_skill (
  ma text PRIMARY KEY CHECK (ma ~ '^[a-z0-9-]{2,60}$'),
  ten text NOT NULL,
  nen_tang text NOT NULL CHECK (nen_tang IN ('facebook', 'tiktok', 'zalo', 'instagram', 'linkedin')),
  mo_ta text NOT NULL DEFAULT '',
  huong_dan_ai text NOT NULL,
  cau_truc text NOT NULL DEFAULT '',
  cta_mac_dinh text NOT NULL DEFAULT '',
  do_dai_toi_da int NOT NULL DEFAULT 1200 CHECK (do_dai_toi_da BETWEEN 100 AND 5000),
  mac_dinh boolean NOT NULL DEFAULT false,
  hoat_dong boolean NOT NULL DEFAULT true,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);

INSERT INTO api.truyen_thong_skill (ma, ten, nen_tang, mo_ta, huong_dan_ai, cau_truc, cta_mac_dinh, do_dai_toi_da, mac_dinh)
VALUES
  (
    'facebook-chuyen-doi',
    'Facebook · Bài chuyển đổi & tương tác',
    'facebook',
    'Tối ưu tỷ lệ bình luận hỏi giá và nhắn tin Messenger cho Fanpage Facebook.',
    'Viết bài Facebook tự nhiên, mở đầu bằng 1 câu hook đánh trúng nhu cầu/nỗi đau thực tế, chia đoạn thoáng có gạch đầu dòng lợi ích rõ ràng, bám 100% số liệu EKG và kết bằng CTA mời bình luận hoặc nhắn tin Messenger nhận ưu đãi.',
    'Hook 1 dòng → 3 lợi ích cốt lõi → Thông tin giá & ưu đãi EKG → CTA bình luận/nhắn Messenger + 3 hashtag.',
    'Bình luận hoặc nhắn tin Messenger ngay để nhận lộ trình chi tiết và giữ suất ưu đãi!',
    1400,
    true
  ),
  (
    'tiktok-ngan-gon',
    'TikTok · Caption ngắn & Kịch bản Hook 3 giây',
    'tiktok',
    'Ngắn gọn, nhịp nhanh, có câu hook 3 giây đầu và caption chuẩn TikTok/Reels.',
    'Viết caption cực gọn, năng lượng trẻ trung, mở đầu bằng câu hook gây tò mò trong 3 giây đầu, nêu đúng 1–2 điểm đắt giá nhất từ EKG và kết thúc bằng câu kêu gọi bấm xem hồ sơ hoặc nhắn tin tư vấn. Tối đa 4–6 dòng.',
    'Hook 3 giây → 2 điểm nổi bật ngắn → CTA inbox + 4 hashtag xu hướng.',
    'Nhắn ngay cho kênh để nhận lịch khai giảng & suất ưu đãi tháng này!',
    450,
    false
  ),
  (
    'zalo-oa-cham-soc',
    'Zalo OA · Tin chăm sóc & ưu đãi khách quen',
    'zalo',
    'Lịch sự, súc tích, thân thiện theo chuẩn tin nhắn Zalo Official Account.',
    'Viết nội dung tin nhắn Zalo OA trang trọng, rõ ràng, cá nhân hóa cách xưng hô (Anh/Chị), trình bày ngắn gọn giá/ưu đãi/chi nhánh từ EKG và hướng dẫn phản hồi trực tiếp SĐT hoặc bấm nút đăng ký.',
    'Lời chào Anh/Chị → Tóm tắt ưu đãi chính thức → Lịch/Chi nhánh → Hướng dẫn phản hồi đăng ký.',
    'Anh/Chị phản hồi trực tiếp tin nhắn này kèm SĐT để chuyên viên giữ suất ưu đãi ạ.',
    700,
    false
  )
ON CONFLICT (ma) DO NOTHING;

ALTER TABLE api.truyen_thong_skill ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_all ON api.truyen_thong_skill;
CREATE POLICY service_all ON api.truyen_thong_skill FOR ALL TO app_service USING (true) WITH CHECK (true);
REVOKE ALL ON api.truyen_thong_skill FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON api.truyen_thong_skill TO app_service;

NOTIFY pgrst, 'reload schema';
