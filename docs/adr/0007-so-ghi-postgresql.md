<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0007: Sổ ghi giấy tờ trong PostgreSQL thay vì ImmuDB

Trạng thái: chấp nhận

## Bối cảnh

Bên nhận cần tin rằng giấy là thật và chưa bị thu hồi; trường cần chứng minh sổ không bị sửa lén. Sổ chỉ có hai loại sự kiện (`cap`, `thu-hoi`) và vài nghìn dòng mỗi năm. Thiết kế đợt này không thêm công nghệ ngoài những dịch vụ đã có.

## Quyết định

Dùng hai bảng chỉ thêm trong PostgreSQL: `api.documents` (một dòng mỗi giấy) và `api.document_events` (chuỗi sự kiện). Mỗi sự kiện lưu `prev_hash` và `hash = SHA-256(prev_hash | mã giấy | loại | lý do | người thực hiện | thời điểm [| niêm phong dòng giấy])`; sự kiện `cap` niêm phong cả dòng `documents` nên sửa dòng đó làm đứt chuỗi. Trigger chặn `UPDATE`, `DELETE`, `TRUNCATE`. Ghi chỉ qua các hàm `SECURITY DEFINER` (`issue_document`, `revoke_document`) dành cho `app_service`, tuần tự hóa bằng khóa tư vấn. `api.verify_ledger()` duyệt lại toàn chuỗi. Giấy được nhận diện bằng UUID v4 không đoán được; trang công khai không có danh sách.

## Phương án đã cân nhắc

- **ImmuDB:** có sẵn bằng chứng toàn vẹn và kiểm toán. Nhưng thêm một dịch vụ, một kiểu truy vấn và một kênh sao lưu khác cho một sổ rất nhỏ; ngoài ra thiết kế đã loại các công nghệ ngoài phạm vi.
- **Blockchain hoặc ký số PAdES:** vượt phạm vi; ký số ghi trong "định hướng phát triển".
- **Bảng thường kèm cột trạng thái:** sửa lén không để lại dấu vết.

## Giấy phép

PostgreSQL License (không thêm thành phần mới).

## Hệ quả

- Chuỗi băm phát hiện sửa dữ liệu nhưng không ngăn được người có quyền siêu quản trị CSDL: họ có thể gỡ trigger hoặc dựng lại cả chuỗi. Một phần việc này được xử lý ở [ADR 0008](0008-moc-so-ghi.md): mốc sổ ghi in trên giấy và nhớ trên máy người kiểm tra giúp phát hiện sổ bị viết lại, trong các giới hạn ghi ở đó; ký số hoặc dịch vụ thời gian ngoài vẫn chưa làm.
- Mọi lần ghi nối tiếp nhau qua một khóa; đủ cho quy mô trường, không hợp với hàng nghìn ghi mỗi giây.
- Có thể thay bằng ImmuDB sau này mà giữ nguyên các hàm `issue_document`, `revoke_document`, `verify_document`.
