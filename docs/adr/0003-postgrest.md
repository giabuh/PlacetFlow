<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0003: PostgreSQL + PostgREST cho dữ liệu có cấu trúc

Trạng thái: chấp nhận

## Bối cảnh

Cần lưu hồ sơ sinh viên, sổ giấy tờ và danh sách đề nghị; có API tự sinh để thêm bảng mới không phải viết thêm điểm cuối; phân quyền theo từng dòng (sinh viên chỉ thấy hồ sơ của mình); và nạp danh sách từ CSV của hệ thống đào tạo.

## Quyết định

PostgreSQL 17 (image `pgvector/pgvector`, để sẵn khả năng lưu vector) và PostgREST 12 trên schema `api`. PostgREST kiểm tra lại token bằng JWKS, chuyển sang role trong claim `role` (`app_user`, `app_service`) và để PostgreSQL áp row-level security theo claim `preferred_username` và vai trò Keycloak. Luật nghiệp vụ (điều kiện cấp giấy, hạn mức, sổ ghi) là hàm SQL trong `app/sql/`, gọi qua `/data/rpc/<tên hàm>`. Nạp lô: `scripts/import-csv.sh` gửi `text/csv` thẳng vào bảng với `Prefer: resolution=merge-duplicates`.

## Phương án đã cân nhắc

- **ORM và API tự viết trong BFF:** nhiều mã hơn, và quyền theo dòng phải làm lại ở tầng ứng dụng.
- **Hasura hoặc Supabase tự dựng:** thêm nhiều thành phần hơn mức cần thiết cho một schema nhỏ.
- **Đặt luật trong mã JavaScript:** dễ viết nhưng khó kiểm thử độc lập; luật SQL được kiểm thử trực tiếp bằng `scripts/test-sql.sh` và dùng chung cho bộ đánh giá.

## Giấy phép

PostgreSQL: PostgreSQL License. PostgREST: MIT. pgvector: PostgreSQL License.

## Hệ quả

- Quyền nằm ở CSDL (RLS, `GRANT`, `SECURITY DEFINER`), nên người viết migration phải thử bằng cả hai vai trò. Mọi bảng mới trong `api` mặc định cấp CRUD cho `app_user`; migration phải `REVOKE` khi không muốn thế (xem `003_ledger.sql`).
- Migration chạy mỗi lần `docker compose up` nên phải chạy lại được và kết thúc bằng `NOTIFY pgrst, 'reload schema';`.
- Logic khóa vào PostgreSQL; đổi sang CSDL khác là viết lại các hàm.
