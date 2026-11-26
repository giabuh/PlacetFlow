<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: nhan-su, kiem-tra-du-lieu

# Chuẩn hoá họ và tên (`chuan-hoa-ho-ten`)

Chuẩn hoá họ và tên người Việt: đưa về dạng NFC, gộp khoảng trắng, viết hoa chữ đầu mỗi từ (kể cả sau gạch nối và dấu nháy), tách họ, tên đệm, tên. Từ đầu là họ, từ cuối là tên, các từ giữa là tên đệm. Rỗng, có chữ số, ký hiệu khác khoảng trắng, gạch nối, dấu nháy, hoặc chỉ một từ thì không hợp lệ.

| Loại | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `hoTen` | Họ và tên |
| Ghi | `hoTenChuan`, `ho`, `tenDem`, `ten` | Kết quả, rỗng nếu không hợp lệ (`tenDem` có thể rỗng) |
| Cổng | `hopLe`, `khongHopLe` | Hợp lệ / không hợp lệ |

Chạy thử tại chỗ (cổng riêng của bạn):

```
node scripts/plugin-thu.mjs plugins/chuan-hoa-ho-ten/plugin.json --port 18801 --input '{"hoTen":"nguyễn  VĂN a"}'
```

Plugin chạy hoàn toàn ngoại tuyến, không gọi mạng (`egress` rỗng). Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
