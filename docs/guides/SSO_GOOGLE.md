<!-- SPDX-License-Identifier: Apache-2.0 -->
# Đăng nhập bằng Google Workspace của trường

Hướng dẫn cấu hình, **chưa được kiểm thử trong dự án này**: bản demo dùng tài khoản nội bộ của Keycloak. Làm theo [tài liệu Keycloak về Identity Brokering](https://www.keycloak.org/docs/latest/server_admin/#_identity_broker) nếu giao diện khác mô tả dưới đây.

Điều kiện của trường: sinh viên có email dạng `<MSSV>@<miền-trường>` (ví dụ `2280600001@sv.truong.edu.vn`) trên Google Workspace. Quy ước của hệ thống là **username = MSSV**: row-level security so `preferred_username` với `student_id`, và CSV nạp danh sách dùng cùng MSSV. Vì vậy chỉ cần lấy phần trước `@` của email làm username; bảng `students` và CSV không đổi.

## 1. Tạo OAuth client ở Google

1. Google Cloud Console, chọn hoặc tạo project của trường, vào **APIs & Services, OAuth consent screen**; chọn kiểu **Internal** (chỉ tài khoản trong tổ chức Workspace đăng nhập được).
2. **Credentials, Create credentials, OAuth client ID**, loại **Web application**.
3. **Authorized redirect URIs:** `https://<miền>/auth/realms/placetflow/broker/google/endpoint`. Google chỉ nhận địa chỉ HTTPS với tên miền công khai (hoặc `localhost`), không nhận địa chỉ IP mạng LAN. Cấu hình mặc định của hệ thống (HTTP, `PUBLIC_URL=http://localhost:9080`) chỉ thử được trên chính máy chạy (`http://localhost:9080/auth/realms/placetflow/broker/google/endpoint`); dùng cho trường thật cần đưa điểm vào lên HTTPS (chưa nằm trong phạm vi hiện tại).
4. Ghi lại **Client ID** và **Client secret**. Không đưa vào kho mã.

## 2. Thêm Identity Provider trong Keycloak

Trang quản trị (`http://127.0.0.1:8081/auth/admin`, chỉ mở được trên chính máy chủ; user `admin`, mật khẩu `KEYCLOAK_ADMIN_PASSWORD` trong `.env`), realm **placetflow**:

1. **Identity providers, Google.**
2. Điền **Client ID** và **Client secret** ở bước 1.
3. **Hosted domain:** nhập miền Workspace của trường (ví dụ `sv.truong.edu.vn`). Keycloak gửi gợi ý `hd` cho Google và từ chối token có miền khác. Đây là giới hạn theo miền email trường: tài khoản Gmail cá nhân không vào được. Không dùng `*`.
4. Bật **Trust email** nếu miền do trường quản lý, để không bắt xác minh email lần nữa.
5. Lưu. Có thể đặt **First login flow override** thành luồng chỉ tạo tài khoản mới, không hỏi cập nhật hồ sơ, để sinh viên đăng nhập một chạm.

## 3. Mapper: lấy phần trước `@` làm username

Trong Identity provider vừa tạo, tab **Mappers, Add mapper**:

| Trường | Giá trị |
|---|---|
| Name | `username-from-email` |
| Sync mode override | `force` (cập nhật mỗi lần đăng nhập) |
| Mapper type | **Username Template Importer** |
| Template | `${CLAIM.email \| localpart}` |
| Target | `LOCAL` |

Thêm mapper thứ hai để người đăng nhập qua Google có vai trò sinh viên:

| Trường | Giá trị |
|---|---|
| Name | `role-sinh-vien` |
| Mapper type | **Hardcoded Role** |
| Role | `sinh-vien` |

Cán bộ CTSV đăng nhập bằng cùng cách, rồi quản trị viên gán vai trò `ctsv` cho tài khoản của họ trong **Users, Role mapping**. Không tự động gán `ctsv` theo email.

## 4. Kiểm tra

1. Mở cửa sổ ẩn danh, vào ứng dụng, chọn nút **Google** ở trang đăng nhập.
2. Đăng nhập bằng email `<MSSV>@<miền-trường>`.
3. Ở Keycloak, **Users** có user mới với username là MSSV. Ở ứng dụng, **Tạo đề nghị** hiện quy trình dành cho `sinh-vien`.
4. Nếu MSSV chưa có trong `api.students`, đề nghị bị nhãn "Không tìm thấy sinh viên". Nạp danh sách bằng `./scripts/import-csv.sh students <tệp.csv>`.

## Lưu ý

- Realm chỉ nạp từ `platform/keycloak/realm-placetflow.json` khi volume trống. Cấu hình làm trong trang quản trị nằm trong cơ sở dữ liệu Keycloak và mất khi xóa `placetflow_pgdata`. Muốn giữ, xuất realm (Realm settings, Action, Partial export) rồi cập nhật JSON, nhớ thay mọi bí mật bằng biến môi trường.
- Microsoft 365 làm tương tự bằng provider **OpenID Connect v1.0** trỏ tới Microsoft Entra ID, cùng mapper `${CLAIM.email | localpart}` (hoặc `preferred_username`).
- Chưa kiểm thử với email không có dạng `<MSSV>@...`: username sinh ra sẽ không khớp `student_id` và sinh viên không thấy hồ sơ của mình.
