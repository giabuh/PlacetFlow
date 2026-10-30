<!-- SPDX-License-Identifier: Apache-2.0 -->
# Trợ lý hoàn thiện hồ sơ CTSV

## Mục tiêu

Giảm hồ sơ gửi sai, lượt trao đổi bổ sung và thời gian đọc lại bằng bốn chức năng đã được người dùng đồng ý triển khai: kiểm tra bản nháp, bổ sung trên hồ sơ cũ, hướng dẫn bước tiếp theo và tổng hợp vướng mắc.

## Hành vi

1. Sinh viên dùng Điền giúp như trước, sau đó thấy trường còn thiếu, kết quả luật SQL, cảnh báo về mục đích/ghi chú và bước cần làm. Kiểm tra bản nháp không tạo quy trình; sinh viên vẫn tự xác nhận gửi. Thay đổi form làm kết quả cũ hết hiệu lực.
2. Cán bộ có lựa chọn Yêu cầu bổ sung và bắt buộc nhập câu hỏi. AI có thể soạn câu hỏi để cán bộ sửa. BPMN giao việc cho chính người khởi tạo; sinh viên sửa các trường gốc rồi gửi lại trong cùng quy trình. Hệ thống lưu câu hỏi, nội dung trước/sau và cho cán bộ xem thay đổi, chạy lại sàng lọc.
3. Danh sách đề nghị giải thích trạng thái từ dữ liệu quy trình và đưa nút Bổ sung hoặc Xem giấy khi hành động đó thực sự tồn tại. Không tự hứa thời hạn trả giấy. Lỗi cấp giấy phải được hiển thị đúng.
4. Chỉ CTSV xem tổng hợp tối đa 100 quy trình giấy xác nhận gần nhất. Số lượng được tính bằng mã; AI nhóm lý do vướng mắc và gợi ý cải thiện. Mỗi nhóm dẫn về các hồ sơ nguồn, ví dụ lấy nguyên văn từ nguồn. AI lỗi vẫn có số liệu và trạng thái rõ ràng.

## Ràng buộc

- Giữ Vue, Fastify, Flowable và model hiện tại; không thêm dependency.
- Luật SQL quyết định điều kiện, cán bộ quyết định duyệt/từ chối/yêu cầu bổ sung.
- Người gửi, quyền task và tên luật lấy từ hệ thống; không tin biến điều khiển từ trình duyệt hoặc AI.
- AI lỗi hoặc trả sai định dạng không được nhận nhãn hợp lệ để duyệt hàng loạt.
- Giữ tương thích phản hồi `/api/agent/draft` và quy trình/hồ sơ cũ; không xóa dữ liệu.
- Trạng thái, nhóm AI, trích dẫn phải truy được về dữ liệu nguồn. Không truyền hồ sơ sinh viên đầy đủ vào lời gọi tổng hợp.
- Các thay đổi phải có unit/integration tests và kiểm tra luồng thật bằng stack Docker khi khả dụng.

## Giới hạn phiên bản đầu

Tư vấn chỉ áp dụng các quy trình và luật đã cấu hình. Không suy diễn quy định ngoài hệ thống, không tự gửi câu hỏi hoặc tự phê duyệt. Phân tích dùng mẫu gần nhất, không suy rộng thành thống kê toàn bộ trường.
