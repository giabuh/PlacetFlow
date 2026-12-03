-- SPDX-License-Identifier: Apache-2.0
-- Sample devices of the enterprise for the device page (033_ot.sql): a server room and a warehouse, their thresholds and the
-- purchase request a breach starts. The Node-RED simulator (profile noi, OT_INGEST_SECRET set) sends their readings.
-- Re-run safe: existing rows are kept.

INSERT INTO api.ot_thiet_bi (id, ten, vi_tri, don_vi) VALUES
  ('phong-may-chu', 'Phòng máy chủ', 'Tầng 3, trụ sở chính', 'Phòng Kế toán'),
  ('kho-hang', 'Kho hàng trung tâm', 'Khu B, kho Bình Dương', 'Kho vận')
ON CONFLICT DO NOTHING;

INSERT INTO api.ot_nguong (thiet_bi, chi_so, ten, toi_thieu, toi_da, quy_trinh, nguoi_de_nghi, mau) VALUES
  ('phong-may-chu', 'nhiet-do', 'Nhiệt độ', 18, 27, 'mua-sam', 'qt.quytrinh', jsonb_build_object(
    'title', 'Sửa điều hòa {thietBi}: {chiSo} {giaTri} vượt ngưỡng {nguong}', 'loaiChi', 'thiet-bi', 'soTien', 8500000,
    'mstNcc', '9900100003', 'note', '{moTa}', 'attachment', '{bangChung}')),
  ('phong-may-chu', 'do-am', 'Độ ẩm', 30, 70, NULL, NULL, '{}'),
  ('phong-may-chu', 'cong-suat', 'Công suất điện', NULL, 6, 'mua-sam', 'qt.quytrinh', jsonb_build_object(
    'title', 'Nâng cấp bộ lưu điện {thietBi}: {chiSo} {giaTri} vượt ngưỡng {nguong}', 'loaiChi', 'thiet-bi', 'soTien', 25000000,
    'mstNcc', '9900100003', 'note', '{moTa}', 'attachment', '{bangChung}')),
  ('kho-hang', 'nhiet-do', 'Nhiệt độ', NULL, 35, NULL, NULL, '{}'),
  ('kho-hang', 'do-am', 'Độ ẩm', NULL, 80, 'mua-sam', 'nv.kho', jsonb_build_object(
    'title', 'Mua máy hút ẩm cho {thietBi}: {chiSo} {giaTri} vượt ngưỡng {nguong}', 'loaiChi', 'thiet-bi', 'soTien', 12000000,
    'mstNcc', '9900100003', 'note', '{moTa}', 'attachment', '{bangChung}'))
ON CONFLICT DO NOTHING;
