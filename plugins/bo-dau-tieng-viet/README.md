<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: khac

# Bỏ dấu tiếng Việt và tạo slug (`bo-dau-tieng-viet`)

Bỏ dấu tiếng Việt (đ thành d, Đ thành D, giữ nguyên khoảng trắng và ký hiệu) và tạo `slug` gồm chữ thường a-z, số 0-9 nối bằng một dấu gạch ngang, tối đa 100 ký tự. Văn bản rỗng sau khi cắt khoảng trắng đi cổng `rong`. `khongDau` dài hơn 2000 ký tự bị cắt cho vừa giới hạn ghi của hệ thống.

| Loại | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `vanBan` | Văn bản |
| Ghi | `khongDau` | Văn bản đã bỏ dấu |
| Ghi | `slug` | Chuỗi chữ thường nối gạch ngang |
| Cổng | `xong`, `rong` | Xong / văn bản rỗng |

Chạy thử tại chỗ (cổng riêng của bạn):

```
node scripts/plugin-thu.mjs plugins/bo-dau-tieng-viet/plugin.json --port 18801 --input '{"vanBan":"Đường Nguyễn Huệ, Quận 1"}'
```

Plugin chạy hoàn toàn ngoại tuyến, không gọi mạng (`egress` rỗng). Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).
