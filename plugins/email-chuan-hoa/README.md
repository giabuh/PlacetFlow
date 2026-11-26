<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: kiem-tra-du-lieu

# Chuẩn hoá và kiểm email (`email-chuan-hoa`)

Cắt khoảng trắng, viết thường toàn bộ địa chỉ email và kiểm cấu trúc: đúng một dấu `@`; phần tên 1-64 ký tự `a-z 0-9 . _ % + -`, không bắt đầu hay kết thúc bằng dấu chấm, không có `..`; tên miền có ít nhất một dấu chấm, nhãn không bắt đầu hay kết thúc bằng `-`, đuôi toàn chữ cái từ 2 ký tự; tổng không quá 254 ký tự. Chỉ kiểm định dạng.

| Loại | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `email` | Địa chỉ email |
| Ghi | `emailChuan` | Email viết thường, rỗng nếu không hợp lệ |
| Ghi | `tenMien` | Phần sau `@`, rỗng nếu không hợp lệ |
| Cổng | `hopLe`, `khongHopLe` | Hợp lệ / không hợp lệ |

Chạy thử tại chỗ (cổng riêng của bạn):

```
node scripts/plugin-thu.mjs plugins/email-chuan-hoa/plugin.json --port 18801 --input '{"email":" Nguyen.Van@Example.COM "}'
```

Plugin chạy hoàn toàn ngoại tuyến, không gọi mạng (`egress` rỗng). Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
