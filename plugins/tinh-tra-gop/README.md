<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: ke-toan

# Tính trả góp (`tinh-tra-gop`)

Tính khoản vay trả góp theo tháng. Lãi suất năm nhập theo điểm cơ bản (1050 = 10,5%/năm), lãi tháng = lãi năm / 12. Hai cách tính: gốc đều (gốc mỗi tháng bằng nhau, lãi tính trên dư nợ giảm dần, tháng đầu trả nhiều nhất) hoặc trả đều hằng tháng (niên kim, mỗi tháng trả một số tiền bằng nhau). Tiền làm tròn đến đồng ở cuối. Chỉ là phép tính tham khảo, không phải hợp đồng của ngân hàng. Chạy offline.

| Loại | Mã | Nhãn | Kiểu |
|---|---|---|---|
| Cấu hình | `cachTinh` | Cách tính | enum (goc-deu / tra-deu) |
| Nhận | `soTienVay` | Số tiền vay (đồng) | long |
| Nhận | `laiSuatNam` | Lãi suất năm (điểm cơ bản, 1050 = 10,5%) | long |
| Nhận | `soThang` | Số tháng vay (1 đến 600) | long |
| Ghi | `traThangDau` | Số tiền trả tháng đầu (đồng) | long |
| Ghi | `tongLai` | Tổng lãi (đồng) | long |
| Ghi | `tongPhaiTra` | Tổng phải trả (đồng) | long |
| Cổng | `xong` | Đã tính | |
| Cổng | `khongHopLe` | Không hợp lệ | |

## Chạy thử

```
node --test plugins/tinh-tra-gop/logic.test.mts
node scripts/plugin-thu.mts plugins/tinh-tra-gop/plugin.json --port 18802 --input '{"soTienVay":12000000,"laiSuatNam":1200,"soThang":12}' --config cachTinh=goc-deu
```

Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
