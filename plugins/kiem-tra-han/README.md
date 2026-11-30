<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: hanh-chinh, cong-van

# Kiểm tra hạn (`kiem-tra-han`)

So ngày hạn chót với hôm nay (giờ Việt Nam, UTC+7) và đi theo một trong ba cổng: còn hạn (nhiều hơn `soNgayCanhBao` ngày), sắp đến hạn (từ 0 đến `soNgayCanhBao` ngày) hoặc quá hạn. Ghi `soNgayConLai`, âm khi đã quá hạn. Chạy offline.

| Loại | Mã | Nhãn | Kiểu |
|---|---|---|---|
| Cấu hình | `soNgayCanhBao` | Số ngày cảnh báo trước hạn | long |
| Nhận | `hanChot` | Hạn chót (YYYY-MM-DD) | string |
| Ghi | `soNgayConLai` | Số ngày còn lại (âm nếu quá hạn) | long |
| Cổng | `conHan` | Còn hạn | |
| Cổng | `sapDenHan` | Sắp đến hạn | |
| Cổng | `quaHan` | Quá hạn | |
| Cổng | `khongHopLe` | Không hợp lệ | |

## Chạy thử

```
node --test plugins/kiem-tra-han/logic.test.mts
node scripts/plugin-thu.mts plugins/kiem-tra-han/plugin.json --port 18802 --input '{"hanChot":"2026-12-01"}' --config soNgayCanhBao=3
```

Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
