<!-- SPDX-License-Identifier: Apache-2.0 -->
# Plugin mẫu: kiểm tra mã số thuế (`mst-check`)

Dịch vụ Python (chỉ dùng thư viện chuẩn) kiểm chữ số kiểm tra của mã số thuế doanh nghiệp Việt Nam: 10 số, hoặc 13 số có mã chi nhánh khi khối được đặt "Chấp nhận mã chi nhánh 13 số". Khoảng trắng và dấu gạch ngang được bỏ qua. Khối plugin có hai cổng: `valid` (hợp lệ) và `invalid` (không hợp lệ), và ghi mã đã chuẩn hoá vào trường `normalized`.

Dịch vụ tự đăng nhập Keycloak bằng client riêng `plugin-mst-check` (client credentials), lấy việc từ API plugin của BFF qua cổng `gateway` (`/api/plugin/jobs/...`, xem `docs/schema/plugin-api.openapi.yaml`) và trả kết quả về. Nó không đọc dữ liệu nào khác. Khoá bí mật và token không bao giờ được ghi log; log chỉ có mã việc và kết quả, không có mã số thuế.

## Cài đặt

1. Vào trang quản trị, mục Plugin, cài gói `plugins/mst-check/plugin.json`.
2. Lấy secret của client:
   - Nếu trang trả `{ clientId, secret }` thì chép `secret` ngay, nó chỉ hiện một lần.
   - Nếu `secret` là `null` kèm thông báo, bấm "Cấp lại secret" (`POST /api/admin/plugins/mst-check/secret`) để tạo secret mới rồi chép.
3. Ghi vào `.env`: `PLUGIN_MST_SECRET=<secret>` và thêm `plugin-mst` vào `COMPOSE_PROFILES` (ví dụ `COMPOSE_PROFILES=plugin-mst`; các profile nối bằng dấu phẩy).
4. Bật plugin trên trang quản trị, rồi chạy `scripts/up.sh` (hoặc `docker compose up -d --build plugin-mst`). Secret rỗng thì dịch vụ không chạy việc nào: nó ghi một dòng cảnh báo rồi đứng chờ; ghi secret vào `.env` rồi chạy lại `scripts/up.sh` để dựng lại dịch vụ.

Token được lấy qua `http://keycloak:8080/auth/...` trong mạng nội bộ. Realm đặt `frontendUrl` là `${PUBLIC_URL}/auth` nên claim `iss` vẫn đúng như BFF mong đợi (`TOKEN_ISSUER`); không cần đi vòng qua cổng công khai.

## Quy trình ví dụ

`example/kiem-tra-nha-cung-cap.bpmn20.xml`: nhập tên nhà cung cấp và mã số thuế, plugin kiểm tra, hợp lệ thì chuyển duyệt, không hợp lệ thì từ chối. Nạp bằng "Nạp / Xuất" ở trang quy trình (cần đã cài và bật plugin, và có nhóm duyệt `phong-a`; nếu chưa có, tạo nhóm này ở trang quản lý vai trò). Tệp này được `app/server/plugins/__tests__/example-bpmn.test.ts` kiểm tra nên không bị lỗi thời.

## Chạy thử

```
cd plugins/mst-check && python3 -I -m unittest
```

Thuật toán nằm ở `mst.py` (nguồn ghi ở đầu tệp), `main.py` là vòng lặp nhận việc; nếu mạng hoặc Keycloak lỗi nó chờ 6, 12, 24 rồi 30 giây giữa các lần thử lại.
