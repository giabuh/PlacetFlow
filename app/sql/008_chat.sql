-- SPDX-License-Identifier: Apache-2.0
-- Team chat notifications (app/server/integrations/chat-notify.js). One row is one message to one channel or one person, written
-- before it is sent: a message survives Mattermost being down or off and goes out at most once (the key is unique).
-- chat_threads keeps the first post of a request in a channel, so later messages about it reply in that thread.
-- Only the BFF (app_service) reads and writes them. Safe to run many times.

CREATE TABLE IF NOT EXISTS api.chat_outbox (
  key text PRIMARY KEY,
  target text NOT NULL CHECK (target ~ '^(ch|dm):.+'),
  case_id text,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  attempts int NOT NULL DEFAULT 0,
  next_try timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE api.chat_outbox IS 'Tin nhắn chờ gửi sang Chat (Mattermost)';
CREATE INDEX IF NOT EXISTS chat_outbox_pending ON api.chat_outbox (next_try) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS api.chat_threads (
  case_id text NOT NULL,
  channel text NOT NULL,
  post_id text NOT NULL,
  PRIMARY KEY (case_id, channel)
);

CREATE TABLE IF NOT EXISTS api.chat_bot_logs (
  id bigserial PRIMARY KEY,
  username text NOT NULL,
  ho_ten text NOT NULL,
  ma_dv text NOT NULL,
  ten_don_vi text NOT NULL,
  chuc_vu text NOT NULL,
  tier text NOT NULL CHECK (tier IN ('nhan-vien', 'truong-phong', 'ban-giam-doc')),
  channel text NOT NULL,
  trigger_type text NOT NULL CHECK (trigger_type IN ('mention', 'slash')),
  question text NOT NULL,
  intent text NOT NULL,
  target_unit text,
  engine text NOT NULL CHECK (engine IN ('rule_dmn', 'ekg_graph', 'cache', 'llm_ai')),
  access_status text NOT NULL CHECK (access_status IN ('allowed', 'denied_role', 'denied_unit')),
  answer text NOT NULL,
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  latency_ms int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE api.chat_bot_logs IS 'Nhật ký kiểm toán hỏi đáp Bot @dxos theo phòng ban';
CREATE INDEX IF NOT EXISTS chat_bot_logs_created_idx ON api.chat_bot_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS chat_bot_logs_unit_idx ON api.chat_bot_logs (ma_dv, created_at DESC);

REVOKE ALL ON api.chat_outbox, api.chat_threads, api.chat_bot_logs FROM anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.chat_outbox, api.chat_threads TO app_service;
GRANT SELECT, INSERT ON api.chat_bot_logs TO app_service;
GRANT USAGE, SELECT ON SEQUENCE api.chat_bot_logs_id_seq TO app_service;

INSERT INTO api.chat_bot_logs (username, ho_ten, ma_dv, ten_don_vi, chuc_vu, tier, channel, trigger_type, question, intent, target_unit, engine, access_status, answer, citations, actions, latency_ms, created_at)
SELECT * FROM (VALUES
  ('nv.mkt', 'Vũ Đức Long', 'mkt', 'Phòng Marketing', 'Nhân viên Marketing', 'nhan-vien', 'phong-marketing', 'mention',
   '@dxos mua thiết bị sự kiện 45 triệu cần cấp nào duyệt và mấy báo giá?', 'han_muc', 'mkt', 'rule_dmn', 'allowed',
   '⚖️ Kết quả tra cứu Luật DMN & Quy chế cho khoản chi 45.000.000 ₫: Lộ trình Trưởng bộ phận → Kế toán thẩm định → Ban Giám đốc phê duyệt cuối. Bắt buộc tối thiểu 03 báo giá độc lập.',
   '["Bảng quyết định DMN dmn_han_muc_duyet · Điều 5.1"]'::jsonb, '[{"label":"Tạo đề nghị mới","href":"#/quy-trinh"},{"label":"Xem Quy chế","href":"#/quy-che"}]'::jsonb, 3, now() - interval '18 minutes'),
  ('nv.mkt', 'Vũ Đức Long', 'mkt', 'Phòng Marketing', 'Nhân viên Marketing', 'nhan-vien', 'phong-marketing', 'slash',
   '/han-muc 45tr', 'han_muc', 'mkt', 'cache', 'allowed',
   '⚖️ Kết quả tra cứu Luật DMN & Quy chế cho khoản chi 45.000.000 ₫ (Phản hồi tức thời từ Bộ nhớ đệm phòng Marketing 60s).',
   '["Bộ nhớ đệm phòng ban (Cache 60s)"]'::jsonb, '[]'::jsonb, 1, now() - interval '17 minutes'),
  ('nv.mkt', 'Vũ Đức Long', 'mkt', 'Phòng Marketing', 'Nhân viên Marketing', 'nhan-vien', 'phong-marketing', 'slash',
   '/ngan-sach', 'ngan_sach', 'mkt', 'rule_dmn', 'denied_role',
   '⛔ Từ chối truy cập theo Ma trận Phân quyền Phòng ban (RBAC): Tra cứu Ngân sách bộ phận yêu cầu vai trò Trưởng bộ phận hoặc Ban Giám đốc.',
   '["Ma trận Phân quyền 3 cấp (RBAC)"]'::jsonb, '[]'::jsonb, 1, now() - interval '14 minutes'),
  ('tp.mkt', 'Hoàng Thu Hà', 'mkt', 'Phòng Marketing', 'Trưởng phòng Marketing', 'truong-phong', 'phong-marketing', 'slash',
   '/ngan-sach', 'ngan_sach', 'mkt', 'ekg_graph', 'allowed',
   '📊 Ngân sách Phòng Marketing năm 2026: Cấp phát 1.200.000.000 ₫ · Đã dùng 780.000.000 ₫ · Đang chờ duyệt 145.000.000 ₫ · Khả dụng 275.000.000 ₫ (Đã sử dụng 77%).',
   '["EKG Node: budget:mkt_2026"]'::jsonb, '[{"label":"Mở nút Ngân sách trên Đồ thị","href":"#/ban-sao"}]'::jsonb, 5, now() - interval '11 minutes'),
  ('tp.mkt', 'Hoàng Thu Hà', 'mkt', 'Phòng Marketing', 'Trưởng phòng Marketing', 'truong-phong', 'phong-marketing', 'slash',
   '/ngan-sach kho', 'ngan_sach', 'kho', 'rule_dmn', 'denied_unit',
   '⛔ Chặn truy cập chéo bộ phận: Tài khoản Hoàng Thu Hà thuộc Phòng Marketing không được phép tra cứu dữ liệu nội bộ của Kho vận.',
   '["Ma trận Phân quyền 3 cấp (RBAC)"]'::jsonb, '[]'::jsonb, 1, now() - interval '8 minutes'),
  ('giamdoc', 'Đỗ Minh Quân', 'bgd', 'Ban Giám đốc', 'Giám đốc', 'ban-giam-doc', 'ban-giam-doc', 'slash',
   '/toan-canh', 'toan_canh', 'bgd', 'ekg_graph', 'allowed',
   '🏛️ Báo cáo Toàn cảnh Điều hành: Tổng ngân sách khả dụng 1.710.000.000 ₫ / 5.750.000.000 ₫. Có 3 khoản chi trọng yếu (> 50 triệu ₫) đang chờ Giám đốc phê duyệt.',
   '["EKG Graph Snapshot · 98 thực thể & 94 liên kết"]'::jsonb, '[{"label":"Mở Đồ thị tổ chức Toàn cảnh","href":"#/ban-sao"}]'::jsonb, 6, now() - interval '4 minutes')
) AS v(username, ho_ten, ma_dv, ten_don_vi, chuc_vu, tier, channel, trigger_type, question, intent, target_unit, engine, access_status, answer, citations, actions, latency_ms, created_at)
WHERE NOT EXISTS (SELECT 1 FROM api.chat_bot_logs);

NOTIFY pgrst, 'reload schema';
