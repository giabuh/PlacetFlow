<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: mua-sam, ke-toan, hanh-chinh

# Duyệt theo số tiền (`duyet-theo-so-tien`)

Chọn cấp duyệt theo số tiền đề nghị, dựa trên hai ngưỡng do quản trị viên đặt. Chạy ngoại tuyến.

| | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `soTien` | Số tiền (đồng), số nguyên từ 0 |
| Cấu hình | `nguong1`, `nguong2` | Ngưỡng 1 và 2 (đồng), `0 < nguong1 < nguong2` |
| Ghi | `capDuyet` | Tên cấp duyệt ("Trưởng phòng", "Giám đốc", "Hội đồng"); rỗng khi không hợp lệ |
| Cổng | `capTruongPhong` | `soTien <= nguong1` |
| | `capGiamDoc` | `soTien <= nguong2` |
| | `capHoiDong` | `soTien > nguong2` |
| | `khongHopLe` | Số tiền âm hoặc không phải số nguyên, hoặc cấu hình sai |

## Chạy thử

```
node scripts/plugin-thu.mjs plugins/duyet-theo-so-tien/plugin.json --input '{"soTien":12000000}' --config nguong1=5000000 --config nguong2=20000000
```
