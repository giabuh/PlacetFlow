<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: ke-toan, mua-sam

# Tính thuế GTGT từ số tiền (`tinh-vat`)

Tính thuế giá trị gia tăng. Với số tiền chưa gồm thuế thì cộng thuế; với số tiền đã gồm thuế thì tách thuế ra. Làm tròn nửa lên đến đồng, bảo đảm `giaChuaThue + tienThue = tongCong`. Thuế suất do người vẽ quy trình chọn, plugin không tự đặt thuế suất hiện hành.

| Loại | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `soTien` | Số tiền (đồng) |
| Cài đặt | `cachTinh` | `chuaThue` hoặc `daGomThue` (bắt buộc) |
| Cài đặt | `thueSuat` | `0`, `5`, `8` hoặc `10` (%, bắt buộc) |
| Ghi | `giaChuaThue`, `tienThue`, `tongCong` | Kết quả (đồng), 0 nếu không hợp lệ |
| Cổng | `xong`, `khongHopLe` | Tính được / số tiền âm hoặc quá lớn |

Chạy thử tại chỗ (cổng riêng của bạn):

```
node scripts/plugin-thu.mts plugins/tinh-vat/plugin.json --port 18801 --input '{"soTien":1100000}' --config cachTinh=daGomThue --config thueSuat=10
```

Plugin chạy hoàn toàn ngoại tuyến, không gọi mạng (`egress` rỗng). Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
