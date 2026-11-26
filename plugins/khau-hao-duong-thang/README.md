<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: ke-toan

# Khấu hao đường thẳng (`khau-hao-duong-thang`)

Khấu hao đường thẳng theo tháng. Số tháng đã khấu hao tính theo tháng dương lịch, từ tháng bắt đầu đến hết tháng của ngày tính (cùng tháng là 1 tháng), tối đa `soThang`. Khấu hao mỗi tháng = nguyên giá / số tháng, làm tròn xuống; tháng cuối nhận phần dư nên hao mòn luỹ kế bằng đúng nguyên giá. Để trống `ngayTinh` thì lấy hôm nay (giờ Việt Nam). Tiền tính bằng đồng. Chạy offline.

| Loại | Mã | Nhãn | Kiểu |
|---|---|---|---|
| Nhận | `nguyenGia` | Nguyên giá (đồng) | long |
| Nhận | `soThang` | Số tháng khấu hao (1 đến 600) | long |
| Nhận | `ngayBatDau` | Ngày bắt đầu khấu hao (YYYY-MM-DD) | string |
| Nhận | `ngayTinh` | Ngày tính (YYYY-MM-DD, để trống là hôm nay) | string |
| Ghi | `khauHaoThang` | Khấu hao mỗi tháng (đồng) | long |
| Ghi | `soThangDaKhauHao` | Số tháng đã khấu hao | long |
| Ghi | `luyKe` | Hao mòn luỹ kế (đồng) | long |
| Ghi | `conLai` | Giá trị còn lại (đồng) | long |
| Cổng | `dangKhauHao` | Đang khấu hao | |
| Cổng | `daHet` | Đã khấu hao hết | |
| Cổng | `khongHopLe` | Không hợp lệ | |

## Chạy thử

```
node --test plugins/khau-hao-duong-thang/logic.test.mjs
node scripts/plugin-thu.mjs plugins/khau-hao-duong-thang/plugin.json --port 18802 --input '{"nguyenGia":10000000,"soThang":12,"ngayBatDau":"2026-01-15","ngayTinh":"2026-03-01"}'
```

Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
