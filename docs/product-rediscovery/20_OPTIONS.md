# Có cần viết lại không? · Phân tích lịch sử ngày 20-12-2026

**D04, 21-12-2026.** Chọn nâng cấp trong dự án hiện tại, gần nhất với B. Bảng dưới lưu phân tích trước quyết định. Xem [nhật ký](DECISIONS.md).

**Phân tích trước khi xác nhận.** A giữ nguyên mô hình hiện hành và thêm tính năng. B tách dần bằng đường nối trong ứng dụng cũ. C viết lại toàn bộ. D tạo lõi riêng và dùng lại có chọn lọc khung vẽ, hợp đồng và kiểm thử. E dùng Frappe Framework làm nền, không mặc định dùng cả ERPNext. Một E khác phải được chấm riêng.

Các số là giả thuyết của người phân tích để lộ cách đánh đổi, không phải kết quả benchmark. 1 bất lợi lớn, 3 có đánh đổi hoặc thiếu dữ kiện, 5 phù hợp mạnh nếu giả định đúng. Tổng bằng tổng điểm nhân trọng số chia 100. Ưu tiên khả năng đạt tầm nhìn, đơn giản và chi phí dài hạn. Chỉ 4% cho chi phí triển khai vì tốc độ không phải ưu tiên hàng đầu. Khả năng bảo vệ dữ liệu, xuất đầy đủ và quyền phân phối là điều kiện bắt buộc, điểm cao không bù được việc trượt điều kiện.

| Tiêu chí | % | A | B | C | D | E | Cơ sở phân biệt |
|---|---:|---:|---:|---:|---:|---:|---|
| Khớp tầm nhìn | 12 | 2 | 4 | 5 | 5 | 4 | Khả năng tạo sổ và giao diện cùng quy trình |
| Đơn giản | 9 | 3 | 3 | 4 | 3 | 3 | Số mô hình người dùng và người vận hành phải hiểu |
| Mở rộng | 6 | 3 | 4 | 4 | 4 | 4 | Nhiều quy trình và nhiều nhóm sử dụng |
| Tùy chỉnh | 8 | 2 | 4 | 5 | 5 | 4 | Trang liên kết, quyền trường, giữ chỉnh sửa |
| Kiến trúc | 7 | 3 | 4 | 3 | 4 | 3 | Ranh giới dữ liệu, thực thi và quyền |
| Ít nợ kỹ thuật | 5 | 2 | 3 | 3 | 4 | 3 | Mức phụ thuộc giả định cũ và chi phí tự xây lại |
| Chi phí triển khai | 4 | 5 | 4 | 1 | 2 | 3 | Khối lượng tích hợp, môi trường và chuyển đổi |
| Bảo trì | 8 | 3 | 3 | 2 | 3 | 3 | Số nơi cần thay đổi khi thêm quan hệ |
| An toàn kỹ thuật | 7 | 4 | 4 | 1 | 3 | 3 | Khả năng tái dùng hành vi đã kiểm thử |
| Rủi ro giấy phép thấp | 7 | 4 | 4 | 4 | 4 | 4 | Giả định dùng Frappe Framework MIT, không kèm ERPNext |
| Nâng cấp | 5 | 3 | 3 | 3 | 4 | 3 | Ảnh hưởng khi đổi engine hoặc framework |
| Kiểm thử | 6 | 5 | 5 | 2 | 4 | 3 | Có thể chạy lại bộ hồi quy cũ với ít thay đổi |
| Chuyển dữ liệu | 5 | 5 | 4 | 1 | 2 | 2 | Khả năng giữ hồ sơ cũ và lịch sử |
| Cộng đồng | 3 | 3 | 3 | 2 | 3 | 4 | Khả năng đóng góp độc lập và tận dụng hệ sinh thái |
| Trải nghiệm phát triển | 3 | 3 | 3 | 3 | 4 | 3 | Số lớp cần học, chạy thử cục bộ |
| Trải nghiệm người dùng | 5 | 2 | 4 | 4 | 4 | 3 | Tự thiết kế từ quy trình, giảm thuật ngữ kỹ thuật |
| **Tổng /5** | **100** | 3.14 | 3.73 | 3.18 | 3.75 | 3.31 | Tạm tính |

Nếu không còn dữ liệu cũ cần di chuyển, bỏ dòng chuyển dữ liệu và chuẩn hóa lại 95 phần còn lại. Theo thứ tự A–E kết quả là 3.04, 3.72, 3.29, 3.84, 3.38.

## Căn cứ và cách bác bỏ

- **A.** [Mã và kiểm thử hiện tại](03_CURRENT_SYSTEM_AUDIT.md) cho thấy có lợi thế về ổn định hành vi và chạy lại kiểm thử. Tuy nhiên thêm trang Vue riêng cho học viên rồi thêm trang khác cho hợp đồng không kiểm chứng khả năng tự tạo ứng dụng. Dùng A làm mốc chi phí.
- **B.** Tách sổ độc lập, kết nối với một khối và một trang thử, dùng lại cơ chế chạy. Thắng nếu thay đổi trong luồng duyệt cũ nhỏ và quyền không bị lặp ở hai nơi. Thua nếu mỗi đối tượng mới phải sửa đồng thời EKG, SQL, biểu mẫu và route.
- **C.** Có tự do thiết kế, chưa có bằng chứng sẽ tạo UX tốt hơn. Phải xây lại xử lý lỗi không rõ kết quả, lịch sử, quyền và xuất dữ liệu. Chỉ mở lại nếu B và D đều không vượt qua ca bắt buộc.
- **D.** Cho phép thử mô hình dữ liệu mới trong khi giữ quy tắc quan trọng đã kiểm chứng. Điểm tầm nhìn 5 là trần kỳ vọng, không phải kết quả đạt được. Hạ điểm khi phải duy trì hai hệ thống định danh, đồng bộ hai chiều hoặc viết lại đa số kiểm thử.
- **E.** [Frappe](07_OPEN_SOURCE.md) tạo nhanh sổ và trang. Có thể mất lợi thế nếu phải thay giao diện, quyền và workflow sẵn có. Cần thử nâng cấp một app riêng không sửa lõi, xuất rồi dựng lại trước khi tính là nền.
- **Kết hợp** chỉ đáng thử khi một thành phần có trách nhiệm rõ. Ví dụ lưu dữ liệu trong sổ, Flowable chạy tiến trình, mã PlacetFlow dựng giao diện. Không ghép hai hệ phân quyền và hai bộ máy trạng thái cùng quyết định một hành động.

## Phép thử kế tiếp, chưa thực hiện

Đối chiếu B và D, thêm E làm đối chứng. Dùng cùng bộ dữ liệu giả và cùng thao tác. Nhập 1.000 dòng hai lần, bao gồm 20 dòng lặp y nguyên, 10 xung đột cùng mã khác chủ và 10 dòng thiếu mã. Định nghĩa bộ kết quả kỳ vọng riêng trước khi thử. Mở 20 lượt v1, xuất bản v2 đổi tên trường và cách phê duyệt, thêm tùy chỉnh thứ tự cột. Kiểm lại sau khởi động lại. Chạy ca hợp đồng có hai nhánh và đổi bản bàn giao trong lúc chờ.

Loại nếu lộ dữ liệu chéo, tự gộp sai, mất tùy chỉnh im lặng, làm đổi chứng cứ cũ, lặp thu tiền hoặc không thể phục hồi bản xuất. Ghi số tệp cần sửa khi thêm ca thứ hai, số dòng nghiệp vụ đặc thù, giờ thiết lập, số dịch vụ bắt buộc, bộ nhớ, độ trễ p95, thao tác người dùng và lỗi nâng cấp. Không gộp số đo với phỏng đoán. Chỉ đưa ra đề nghị chốt sau khi người sáng lập xem kết quả.


### Kiểm chứng D03 trước khi chọn mã nguồn

Đề xuất ban đầu trước khi xác nhận tình trạng sử dụng là thử tái cấu trúc từng phần trên bản sao tách biệt. Viết mới phần sổ, liên kết nhiều lượt và kiểm tra thay đổi quyền khi xuất bản. Thử nối với khung vẽ, kiểm tra gói, phiên bản luật và cơ chế đăng nhập hiện có. Đây là thứ tự thử nghiệm, chưa phải quyết định triển khai.

- Đổi bố cục trong quyền đã giao phải tự xuất bản được. Thêm số tiền vào trang giáo vụ phải dừng chờ phê duyệt, kể cả khi thêm gián tiếp qua báo cáo hoặc trường liên kết.
- Nếu đổi bản nháp sau khi được duyệt, phải kiểm lại đúng nội dung được phép phát hành. Thu hồi quyền của người xuất bản giữa lúc soạn và lúc phát hành phải có hiệu lực.
- Lặp lại với hợp đồng và biên bản nghiệm thu. Nếu phải viết lại quy tắc cho từng màn hình, duy trì hai nơi quyết định quyền hoặc sửa lõi cũ cho mỗi loại sổ, thử D với cùng tiêu chí trước khi chốt.

### Cập nhật sau xác nhận của người sáng lập · 20-12-2026

Chưa có khách hàng thực tế. Bỏ trọng số chuyển dữ liệu khách hàng từ bản OLP trong so sánh hiện tại. Vẫn giữ bản cũ, các mẫu, quyền xuất dữ liệu và yêu cầu nâng cấp an toàn về sau. Nhập Excel của khách mới theo D02 vẫn cần kiểm chứng.

| Hướng | Điểm /5 khi bỏ chi phí di chuyển hồ sơ cũ |
|---|---:|
| D · Lõi mới, tái sử dụng chọn lọc | 3,84 |
| B · Tái cấu trúc dần | 3,72 |
| E · Nền Frappe | 3,38 |
| C · Viết lại toàn bộ | 3,29 |
| A · Tiếp tục như hiện tại | 3,04 |

Đề xuất nghiên cứu D trước, B làm đối chứng. Chênh lệch chưa vững. Nếu điểm khớp tầm nhìn của D giảm từ 5 xuống 4, D còn 3,7158 và ngang B trước làm tròn. Vì thế cần chứng minh được lợi ích bằng bài thử thay đổi nghiệp vụ.

Khảo sát tĩnh main 297f3f1e trong app/server, bỏ __tests__, đếm các tệp .ts chứa mệnh đề from với đường dẫn tương đối bắt đầu bằng ../ trỏ tới tệp .ts có thật ngoài thư mục đang xét. Có 18/26 tệp canvas, 11/16 workflow và 8/9 requests. Có tính cả nhập kiểu, không tính thư viện ngoài và import động. Đây là tín hiệu về công việc cần làm khi tách mã, không phải số lỗi hoặc thước đo chi phí. Không mặc định sao chép nguyên thư mục là chạy được.

Phép thử phân biệt hai hướng là thêm nghiệp vụ hợp đồng sau khi đã dựng sổ học viên. Đo nơi phải sửa, số quy tắc quyền phải lặp lại và hành vi cũ còn giữ được. Với D, thử dùng lại kiểm thử và hợp đồng trước, sau đó mới nối từng thành phần. Nếu B làm được bằng cấu hình với ít phần phải bảo trì hơn và đạt cùng tiêu chí D03, ưu tiên B. Chưa quyết định repository, stack hay triển khai.
