<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: ke-toan

# Đọc số tiền bằng chữ (`doc-so-tien`)

Đổi số tiền đồng thành chữ tiếng Việt, viết hoa chữ đầu, kết thúc bằng "đồng" (ví dụ 21 thành "Hai mươi mốt đồng"). Hỗ trợ từ 0 đến 999.999.999.999.999; số âm hoặc lớn hơn đi cổng `khongHopLe`.

| Loại | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `soTien` | Số tiền (đồng, số nguyên) |
| Cài đặt | `cachDocLinh` | `linh` hoặc `lẻ` (bắt buộc) |
| Ghi | `bangChu` | Số tiền bằng chữ, rỗng nếu không hợp lệ |
| Cổng | `xong`, `khongHopLe` | Đọc được / số âm hoặc quá lớn |

Chạy thử tại chỗ (cổng riêng của bạn):

```
node scripts/plugin-thu.mjs plugins/doc-so-tien/plugin.json --port 18801 --input '{"soTien":1200000}' --config cachDocLinh=linh
```

Plugin chạy hoàn toàn ngoại tuyến, không gọi mạng (`egress` rỗng). Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
