<!-- SPDX-License-Identifier: Apache-2.0 -->
# Mẫu plugin Node (`sdt-chuan-hoa`)

Plugin Node 20 chỉ dùng thư viện chuẩn (`fetch`). Ví dụ làm sẵn: chuẩn hoá số điện thoại Việt Nam, cổng `hopLe` và `khongHopLe`, ghi `soChuan`.

| Tệp | Việc |
|---|---|
| `plugin.json` | Bản kê khai: dữ liệu nhận, dữ liệu ghi, cổng. Sửa theo plugin của bạn. |
| `logic.mjs` | Phần thuần, không mạng: hàm `handle(job)`. Đây là chỗ bạn sửa. |
| `logic.test.mjs` | Kiểm thử cho `logic.mjs`. |
| `main.mjs` | Vòng nhận việc (token, nhận, hoàn thành, báo lỗi, chờ 6/12/24/30 giây khi lỗi). Thường không cần sửa. |
| `Dockerfile` | Ảnh `node:20-alpine`, chạy không phải root. |

## Làm theo

```
cp -r plugins/mau-node plugins/ten-cua-ban      # đổi id trong plugin.json
node scripts/plugin-kiem.mjs plugins/ten-cua-ban/plugin.json
node --test plugins/ten-cua-ban/logic.test.mjs
node scripts/plugin-thu.mjs plugins/ten-cua-ban/plugin.json --input '{"soDienThoai":"0912 345 678"}'
docker build -t ten-cua-ban plugins/ten-cua-ban
```

`plugin-thu` dựng một máy chủ giả thay cho BFF và Keycloak, đưa cho dịch vụ một việc và kiểm kết quả đúng như BFF làm, nên không cần chạy cả hệ thống.

## Chạy thật

Biến môi trường: `PLACETFLOW_URL`, `KEYCLOAK_TOKEN_URL`, `PLUGIN_CLIENT_ID` (`plugin-<id>`), `PLUGIN_CLIENT_SECRET`. Xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md). Đừng ghi secret hay dữ liệu hồ sơ vào log.
