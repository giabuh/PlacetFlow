<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0001: Keycloak cho định danh và SSO

Trạng thái: chấp nhận

## Bối cảnh

Hệ thống cần đăng nhập tập trung cho sinh viên và cán bộ, phân vai trò (`sinh-vien`, `ctsv`), cấp token mà cổng API và PostgreSQL tự kiểm tra được, và sau này nối với Google Workspace hoặc Microsoft 365 của trường. Trường nhỏ không có đội IT nên không thể tự viết và vá một hệ thống đăng nhập.

## Quyết định

Dùng Keycloak 26 với một realm `placetflow` nạp từ `platform/keycloak/realm-placetflow.json`. Ba client: `placetflow-web` (công khai, PKCE), `placetflow-gateway` (APISIX kiểm tra token) và `placetflow-bff` (client credentials cho dịch vụ nền tảng). Mỗi client có mapper `postgrest-role` đặt claim `role` (`app_user` hoặc `app_service`) để PostgREST chọn vai trò CSDL. Username của sinh viên là MSSV. Đăng nhập Google: xem [hướng dẫn](../guides/SSO_GOOGLE.md).

## Phương án đã cân nhắc

- **Tự viết đăng nhập trong BFF:** nhanh lúc đầu nhưng phải tự lo băm mật khẩu, khóa tài khoản, SSO, nên không chọn.
- **Dịch vụ định danh bên ngoài (SaaS):** không chạy được bằng một lệnh trên máy trường và phụ thuộc Internet.
- **Các máy chủ OIDC nhẹ hơn (ORY, Authentik, ...):** chưa thử trong dự án này; Keycloak chọn vì có sẵn Identity Provider Google/Microsoft, mapper và nạp realm từ một tệp JSON.

## Giấy phép

Apache-2.0.

## Hệ quả

- Realm chỉ được nạp khi volume `placetflow_pgdata` còn trống: đổi user, vai trò hay client trong JSON phải xóa volume mới áp dụng (README, mục "Cài đặt và chạy").
- Keycloak đang chạy `start-dev` (HTTP); production cần cấu hình riêng.
- Keycloak dùng nhiều RAM hơn các giải pháp nhẹ; chấp nhận để đổi lấy tính năng có sẵn.
