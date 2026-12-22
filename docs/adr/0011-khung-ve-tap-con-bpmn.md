<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0011: Khung vẽ dựng trên một tập con BPMN, gói BPMN là nguồn sự thật

Trạng thái: áp dụng cho phiên bản hiện tại. [ADR 0018](0018-json-workflow-source.md) thay đổi nguồn định nghĩa chính cho phiên bản nâng cấp.

## Bối cảnh

Người dựng quy trình là quản trị quy trình của một phòng ban, không phải lập trình viên. Họ cần vẽ luồng duyệt chi, chạy thử và triển khai mà không viết mã. Flowable ([ADR 0005](0005-flowable.md)) chạy đủ BPMN 2.0, kể cả script, lớp Java và biểu thức JUEL. Mở cả BPMN cho người không chuyên vừa khó dùng, vừa là đường chạy mã tùy ý trên máy chủ.

## Quyết định

- **Gói BPMN/DMN là nguồn sự thật.** Khung vẽ giữ một sơ đồ khối (`placetflow-canvas/1`), nhưng sơ đồ đó luôn được đọc ra từ gói (`packageToGraph`) và ghi lại thành gói (`graphToPackage`). Không có bản lưu thứ hai. Vị trí khối nằm trong BPMN DI, nên gói xuất ra vẫn là BPMN 2.0 và DMN 1.3 chuẩn, có thêm phần mở rộng `flowable:` và `placetflow:`.
- **Chỉ một tập con BPMN.** Khung vẽ có 13 loại khối nghiệp vụ (`KINDS` trong `app/server/canvas/model.ts`: duyệt, người xử lý, rẽ nhánh, quy tắc tính, tra dữ liệu, ghi dữ liệu, cấp văn bản, sàng lọc AI, trả lại người gửi, kết quả…); khối có người làm gắn được hẹn giờ. Mỗi khối thành `userTask`, `serviceTask`, `exclusiveGateway`, `boundaryEvent` có hẹn giờ hoặc bảng DMN. `workflow/validate.ts` là danh sách cho phép thẻ, thuộc tính và biểu thức. Mọi gói, dù vẽ, tải lên hay do AI vẽ, đều qua bộ kiểm này trước khi triển khai.
- **AI chỉ vẽ nháp.** `from-spec` đổi bản đặc tả của model thành sơ đồ rồi đi qua đúng các bước kiểm tra như sơ đồ người vẽ. Không có đường nào để AI triển khai.

## Phương án đã cân nhắc

- **Nhúng trình vẽ BPMN đầy đủ (bpmn-js):** người dùng phải hiểu gateway, token và biểu thức. Mỗi phần tử mở thêm là một chỗ phải kiểm an toàn.
- **Định dạng quy trình riêng, sinh BPMN lúc triển khai:** có hai nguồn sự thật, và gói tải lên từ hệ thống khác không mở lại được trên khung vẽ.

## Giấy phép

Không thêm thành phần mới.

## Hệ quả

- Chưa có duyệt song song, quy trình con, sự kiện tin nhắn hay thông báo ([LIMITATIONS.md](../LIMITATIONS.md)). Thêm phần tử nào phải thêm cả khối, bộ mã hóa hai chiều, luật kiểm và dòng cho phép trong `validate.ts`.
- Gói BPMN viết tay dùng phần tử ngoài tập con sẽ bị từ chối khi tải lên ([ADD_A_PROCESS.md](../guides/ADD_A_PROCESS.md)).
- Công cụ khác (bpmn.io, Camunda Modeler) mở được gói xuất ra để xem, nhưng sửa ở đó rồi nạp lại phải giữ trong tập con.
