<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: nhan-su

# Kiểm tra tuổi (`kiem-tra-tuoi`)

Tính tuổi tròn năm từ ngày sinh đến hôm nay (giờ Việt Nam) rồi so với tuổi tối thiểu `tuoiToiThieu` do quản trị viên đặt (ví dụ 18 tuổi). Ngày sinh ở tương lai là không hợp lệ. Người sinh ngày 29/2: năm không nhuận, sinh nhật tính vào 1/3. Chạy offline.

| Loại | Mã | Nhãn | Kiểu |
|---|---|---|---|
| Cấu hình | `tuoiToiThieu` | Tuổi tối thiểu (năm) | long |
| Nhận | `ngaySinh` | Ngày sinh (YYYY-MM-DD) | string |
| Ghi | `tuoi` | Tuổi tròn năm | long |
| Cổng | `duTuoi` | Đủ tuổi | |
| Cổng | `chuaDuTuoi` | Chưa đủ tuổi | |
| Cổng | `khongHopLe` | Không hợp lệ | |

## Chạy thử

```
node --test plugins/kiem-tra-tuoi/logic.test.mts
node scripts/plugin-thu.mts plugins/kiem-tra-tuoi/plugin.json --port 18802 --input '{"ngaySinh":"2000-05-20"}' --config tuoiToiThieu=18
```

Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
