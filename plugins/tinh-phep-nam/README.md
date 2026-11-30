<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: nhan-su

# Tính ngày phép năm (`tinh-phep-nam`)

Tính số ngày phép năm theo Điều 113-114 Bộ luật Lao động 2019. Đủ 12 tháng làm việc: số ngày cơ bản (12, 14 hoặc 16 do quản trị viên chọn) cộng 1 ngày cho mỗi 5 năm thâm niên. Chưa đủ 12 tháng: số tháng làm việc tròn x số ngày cơ bản / 12, làm tròn xuống. Đây là mức theo luật; quy chế nội bộ hoặc hợp đồng lao động có thể cho nhiều hơn, khi đó không dùng kết quả này làm mức cuối cùng. Chạy offline.

| Loại | Mã | Nhãn | Kiểu |
|---|---|---|---|
| Cấu hình | `soNgayCoBan` | Số ngày phép cơ bản | enum (12 / 14 / 16) |
| Nhận | `ngayVaoLam` | Ngày vào làm (YYYY-MM-DD) | string |
| Ghi | `thamNienNam` | Thâm niên (năm tròn) | long |
| Ghi | `soThangLamViec` | Số tháng làm việc (tháng tròn) | long |
| Ghi | `soNgayPhep` | Số ngày phép năm | long |
| Cổng | `xong` | Đã tính | |
| Cổng | `khongHopLe` | Không hợp lệ | |

## Chạy thử

```
node --test plugins/tinh-phep-nam/logic.test.mts
node scripts/plugin-thu.mts plugins/tinh-phep-nam/plugin.json --port 18802 --input '{"ngayVaoLam":"2019-03-15"}' --config soNgayCoBan=12
```

Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
