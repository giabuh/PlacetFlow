<!-- SPDX-License-Identifier: Apache-2.0 -->
# Mẫu plugin Node (`sdt-chuan-hoa`)

Plugin TypeScript chạy trực tiếp trên **Node.js 22.18+** (không cần bước biên dịch), chỉ dùng thư viện chuẩn (`fetch`). Ví dụ làm sẵn: chuẩn hoá số điện thoại Việt Nam, cổng `hopLe` và `khongHopLe`, ghi `soChuan`.

| Tệp | Việc |
|---|---|
| `plugin.json` | Bản kê khai: dữ liệu nhận, dữ liệu ghi, cổng. Sửa theo plugin của bạn. |
| `logic.mts` | Phần thuần, không mạng: hàm `handle(job)`. Đây là chỗ bạn sửa. |
| `logic.test.mts` | Kiểm thử cho `logic.mts`. |
| `main.mts` | Vòng nhận việc (token, nhận, hoàn thành, báo lỗi, chờ 6/12/24/30 giây khi lỗi). Thường không cần sửa. |
| `Dockerfile` | Ảnh `node:22-alpine`, chạy trực tiếp `node main.mts`, không phải root. |

## Làm theo

```bash
cp -r plugins/mau-node plugins/ten-cua-ban      # đổi id trong plugin.json
node scripts/plugin-kiem.mts plugins/ten-cua-ban/plugin.json
node --test plugins/ten-cua-ban/logic.test.mts
node scripts/plugin-thu.mts plugins/ten-cua-ban/plugin.json --input '{"soDienThoai":"0912 345 678"}'
docker build -t ten-cua-ban plugins/ten-cua-ban
```

`plugin-thu` dựng một máy chủ giả thay cho BFF và Keycloak, đưa cho dịch vụ một việc và kiểm kết quả đúng như BFF làm, nên không cần chạy cả hệ thống.

## Hợp đồng kiểu & ngôn ngữ

Trong kho mã, bạn có thể nhập hợp đồng kiểu từ lõi bằng `import type` để `tsc` kiểm tra lúc viết:

```ts
import type { PluginJob, PluginCompletion } from '../../app/server/plugins/types.ts'

export function handle(job: PluginJob): PluginCompletion {
  // ...
}
```

Node 22.18+ xóa toàn bộ dòng `import type` ở thời điểm chạy, nên `Dockerfile` chỉ cần chép `main.mts` và `logic.mts` vào ảnh `node:22-alpine` mà không cần chép thư mục `app/`.

Giao thức plugin chỉ đi qua HTTP JSON và hoàn toàn độc lập ngôn ngữ: plugin cộng đồng viết bằng JavaScript thuần (`main.mjs` — `scripts/plugin-thu.mts` tự nhận cả `main.mts` lẫn `main.mjs`) hoặc ngôn ngữ khác (như Python ở [`plugins/mst-check`](../mst-check/README.md)) vẫn chạy bình thường, không bị buộc dùng TypeScript.

## Chạy thật

Biến môi trường: `PLACETFLOW_URL`, `KEYCLOAK_TOKEN_URL`, `PLUGIN_CLIENT_ID` (`plugin-<id>`), `PLUGIN_CLIENT_SECRET`. Xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md). Đừng ghi secret hay dữ liệu hồ sơ vào log.
