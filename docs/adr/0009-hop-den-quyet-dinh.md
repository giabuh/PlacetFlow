<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0009: Hộp đen quyết định trong sổ ghi

Trạng thái: chấp nhận

## Bối cảnh

Người duyệt một khoản chi quyết định dựa trên bảng tác động của đồ thị lúc đó; đồ thị đổi liên tục nên về sau không dựng lại được họ đã thấy gì. Sổ ghi ([ADR 0007](0007-so-ghi-postgresql.md)) đã có chuỗi băm và kiểm chứng, nhưng chỉ có dòng `cap` và `thu-hoi`, mỗi dòng gắn một văn bản; từ chối hay yêu cầu bổ sung không có văn bản.

## Quyết định

Thêm loại dòng `quyet-dinh` với `document_id` rỗng (ràng buộc: chỉ loại này mới rỗng). Nội dung đã niêm phong (JSON, tối đa 64 KB) nằm ở bảng chỉ thêm `api.hop_den`; SHA-256 của nó đi vào `reason` của dòng sổ, đã nằm trong phép băm, nên **hàm băm, `verify_ledger`, `check_anchors` và trang công khai không đổi và dòng cũ băm đúng như trước**. Ghi và kiểm chỉ qua `api.ghi_hop_den` và `api.kiem_hop_den` của dịch vụ, trong một giao dịch dưới khóa của sổ. Nội dung được tính lại trên máy chủ cho người quyết định, không do trình duyệt gửi; không có câu tóm tắt AI.

## Phương án đã cân nhắc

- **Bảng riêng, không vào sổ:** không có chuỗi băm, sửa lén không để lại dấu vết.
- **Cấp một văn bản cho mỗi quyết định:** từ chối và bổ sung không có văn bản, và sẽ làm sổ văn bản lẫn việc khác.
- **Hàng đợi (outbox) để ghi đúng một lần:** đã làm sau ADR này, xem hệ quả.

## Giấy phép

Không thêm thành phần mới.

## Hệ quả

- Quyết định không bao giờ bị chặn bởi hộp đen. Ghi qua outbox bền (`app/server/ekg/hop-den-outbox.ts`): bản niêm phong được ghi tạm xuống đĩa trước khi Flowable nhận quyết định, rồi thử lại và đối chiếu với lịch sử Flowable cho đến khi vào sổ; `api.ghi_hop_den` idempotent theo `task_id` nên mỗi quyết định có đúng một dòng. Bản tạm chỉ nằm trên đĩa cục bộ của `app`.
- `api.kiem_hop_den` duyệt cả sổ mỗi lần gọi, như `verify_ledger`.
- Cũng như ADR 0008, người có quyền quản trị CSDL vẫn viết lại được cả chuỗi lẫn nội dung; dòng `quyet-dinh` không có mốc in ra ngoài.

## Bổ sung 10/11/2026: niêm phong mang các Điều quy chế

Nội dung niêm phong có thêm trường tùy chọn `quyChe`: các Điều quy chế mà quy trình thực thi lúc quyết định, lấy từ liên kết đã xác nhận với phiên bản mới nhất của từng quy chế (`app/server/ekg/can-cu.ts`, gọi trong `sealFor`). Không đổi SQL: `api.ghi_hop_den` băm nguyên nội dung nhận được, nên hàm băm và các dòng cũ không đổi, và bản ghi niêm phong trước đó (không có `quyChe`) vẫn mở và kiểm được. Không có liên kết xác nhận thì `quyChe` là danh sách rỗng; đọc lỗi thì `quyChe: null` và `quyCheLoi: true`, quyết định không bị chặn hay đổi. Trang bản ghi thành **Tờ căn cứ** in được, kèm mã QR mở bản ghi trong hệ thống (cần đăng nhập, không có route công khai mới). Tờ liệt kê các Điều quy trình thực thi, không ghi dòng bảng luật nào đã khớp cho đề nghị đó, vì chưa có lịch sử khớp. Sổ ghi vẫn chỉ cho thấy nội dung không bị sửa, không cho thấy quyết định đúng hay sai.
