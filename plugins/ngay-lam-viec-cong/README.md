<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: hanh-chinh, cong-van

# Cộng ngày làm việc (`ngay-lam-viec-cong`)

Cộng thêm số ngày làm việc vào một ngày để ra ngày đến hạn (ví dụ hạn trả lời công văn, hạn xử lý hồ sơ). Ngày bắt đầu không tính. Chủ nhật luôn nghỉ; thứ Bảy nghỉ hay không do cấu hình; ngày lễ dương lịch cố định 1/1, 30/4, 1/5, 2/9 tự bỏ; các ngày nghỉ đổi theo năm (Tết, Giỗ Tổ, ngày nghỉ bù) quản trị viên khai ở cấu hình `ngayNghiThem`. Chạy offline.

| Loại | Mã | Nhãn | Kiểu |
|---|---|---|---|
| Cấu hình | `nghiThuBay` | Thứ Bảy có nghỉ không | enum (co / khong) |
| Cấu hình | `ngayNghiThem` | Ngày nghỉ thêm (YYYY-MM-DD, cách nhau dấu phẩy) (tuỳ chọn) | string |
| Nhận | `ngayBatDau` | Ngày bắt đầu (YYYY-MM-DD) | string |
| Nhận | `soNgay` | Số ngày làm việc cần cộng (1 đến 366) | long |
| Ghi | `ngayDenHan` | Ngày đến hạn (YYYY-MM-DD) | string |
| Cổng | `xong` | Đã tính | |
| Cổng | `khongHopLe` | Không hợp lệ | |

## Chạy thử

```
node --test plugins/ngay-lam-viec-cong/logic.test.mts
node scripts/plugin-thu.mts plugins/ngay-lam-viec-cong/plugin.json --port 18802 --input '{"ngayBatDau":"2026-11-26","soNgay":4}' --config nghiThuBay=co
```

Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
