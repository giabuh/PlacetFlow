# Từ công việc đến ứng dụng · giả thuyết ngày 20-12-2026

**Đề xuất để thử.** Khi trưởng vận hành vẽ một bước, hỏi ai làm, cần biết gì, được sửa gì và kết quả nào cho phép đi tiếp. Khi một tên như “học viên” xuất hiện lần nữa, cho xem một ví dụ cụ thể để xác nhận dùng lại sổ. Chỉ mở phần quản lý cấu trúc khi cần. Một nhân viên có thể bắt đầu ngày làm việc từ việc đang chờ hoặc tìm người, dù người thiết kế đã bắt đầu từ quy trình.

## Ca 1 · Trung tâm đào tạo

[Bản thử có hướng dẫn](prototype/ghi-danh.html) mô phỏng tác động của một quy tắc. Bật xác nhận học phí để thấy việc của kế toán, sau đó thử bỏ bước này để giáo vụ nhận việc trực tiếp. Hai lượt đều giữ hồ sơ A1. Các màn hình đã được dựng sẵn.

Dữ liệu giả. HV-017 Nguyễn Lan và HV-018 Duy Anh dùng chung số. Excel có lượt ĐK-001 A1 của Lan lặp hai dòng, một học viên mới và một lượt chưa nhận diện. [Mở bản thử cũ](prototype/ghi-danh-v1.html), mở phần đối chiếu, thử gộp theo điện thoại rồi chọn để riêng, nhập lại cùng bảng. Tiếp tục với HV-017, kéo xếp lớp lên trước bước thu phí rồi khôi phục, chuyển vai, trả lại, hủy sau thu. Hai bài thử dùng trạng thái độc lập, chỉ mô phỏng thao tác. Chưa đọc Excel, thi hành quyền thật, chạy BPMN hoặc lưu sau khi tải lại.

~~~mermaid
erDiagram
    Student ||--o{ Enrollment : registers
    Course ||--o{ Enrollment : chosen
    Enrollment ||--o{ Payment : receives
    Enrollment ||--o{ Placement : changes
    Class ||--o{ Placement : hosts
    Enrollment ||--o{ WorkflowRun : involves
    WorkflowRun ||--o{ Task : assigns
~~~

Biểu đồ đơn giản hóa theo giả định một khoản thu cho một lượt. Nếu gia đình trả một lần cho hai con, cần phân bổ khoản thu giữa nhiều lượt. Nếu giữ chỗ trước thanh toán, tách giữ chỗ có thời hạn khỏi xếp lớp chính thức. Nếu bán theo gói nhiều khóa, kiểm tra lại đơn vị đăng ký. Không dùng số điện thoại, tên hay cặp học viên–khóa làm định danh duy nhất.

| Lúc làm việc | Trưởng vận hành xác nhận | Hệ thống có thể đề xuất hoặc sinh |
|---|---|---|
| Tiếp nhận và tư vấn | Cột nào xác định học viên, trường nào dùng lại, ai quyết định khi nghi trùng | Bản xem trước thêm, bỏ lặp, xung đột, cách ly. Sổ và trang cá nhân có lịch sử. |
| Đăng ký | Một lượt cho một khóa, học lại có lượt mới, giá tại ngày đăng ký | Phiếu chọn học viên hiện có, khóa và giá tại thời điểm chốt. Không cập nhật giá cũ khi sửa bảng giá. |
| Thanh toán | Nguồn xác nhận, thu một phần có đủ điều kiện không, ai được hoàn | Hộp việc kế toán, trạng thái chờ, liên kết biên nhận. Không suy ra đã thu từ việc đã bấm gửi. |
| Xếp lớp | Điều kiện, sĩ số và ngoại lệ giữ chỗ | Danh sách đủ điều kiện cho giáo vụ, không đưa số tiền hoặc chứng từ. Kiểm tra hai người nhận ghế cuối cùng cùng lúc. |
| Học, đánh giá, cấp giấy, chăm sóc | Tiêu chí đạt, người ký, phạm vi liên hệ | Việc cho giáo viên, danh sách chờ cấp giấy, lịch nhắc nếu được phép. Chữ ký chuyên dụng cần tích hợp đã kiểm chứng. |

Báo cáo kiểm tra chéo. Một người học hai khóa cho 1 học viên, 2 lượt. Hủy lượt hai giữ nguyên lượt đầu và ghi nhận xử lý hoàn tiền riêng. Trả về giữ mã lượt, lưu lý do và người sửa. Bản v2 thêm người bảo trợ, không bắt hồ sơ v1 hoàn tất phải có trường đó. Dữ liệu lịch sử không tự mở việc. Người nghỉ bị thu hồi quyền hiện tại, quản lý nhận danh sách việc cần bàn giao, lịch sử vẫn ghi người đã thực hiện.

## Ca 2 · Công ty gia công phần mềm

Khách hàng C17 có hai hợp đồng H1, H2. H1 có hai mốc nghiệm thu, M1 đã ký, M2 đang sửa. PM nhập danh sách khách, hợp đồng, phụ lục và mốc. Chọn dùng chung khách, mỗi mốc có phiên bản bàn giao và bằng chứng riêng. Chưa cần đồng bộ toàn bộ công việc kỹ thuật.

~~~mermaid
flowchart LR
  C[Khách C17] --> H1[Hợp đồng H1]
  C --> H2[Hợp đồng H2]
  H1 --> M1[M1 đã ký]
  H1 --> M2[M2 bản 3]
  M2 --> QA[QA kiểm thử]
  M2 --> PM[PM đối chiếu phạm vi]
  QA --> J{Cùng bản và đủ hai xác nhận?}
  PM --> J
  J -->|Đủ| K[Khách nghiệm thu]
  J -->|Thiếu| R[Sửa và đánh giá lại]
  K -->|Đồng ý| B[Kế toán lập đề nghị thu]
~~~

- Đầu ra đề xuất gồm trang khách hàng, hợp đồng và mốc liên kết, hộp việc QA, cổng xác nhận chỉ đọc đúng bản giao, báo cáo mốc trễ và giá trị đã nghiệm thu chưa lập đề nghị thu. Không cộng giá trị cả hợp đồng theo số mốc.
- QA xem bằng chứng kiểm thử, khách chỉ thấy bản được gửi thuộc hợp đồng của mình, kế toán thấy số tiền đủ điều kiện. Người có hai vai vẫn phải tuân quy tắc không tự phê duyệt khi được cấu hình.
- Nếu PM đổi phạm vi khi QA đã duyệt bản 3, bản 4 không được dùng nhầm xác nhận cũ. Nếu H2 bị hủy, C17 và H1 vẫn tồn tại. Chuyển PM sang chi nhánh khác phải tái tính quyền. Mốc cũ giữ luật v1 trừ khi người có thẩm quyền duyệt chuyển đổi có xem trước.
- Tổng quát hóa có ích là nhiều xác nhận trên cùng phiên bản bằng chứng. Đồng bộ Git, ký điện tử và tính doanh thu theo hợp đồng cần bộ kết nối hoặc nghiệp vụ chuyên ngành. Không đưa chúng vào lõi chỉ vì ca này.

## Sáu phép thử đối chứng trên giấy

| Bắt đầu và luồng | Sổ và giao diện đề xuất, quyền | Ngoại lệ, thay đổi và chỉ số |
|---|---|---|
| Sản xuất · nhập lệnh và lô, cấp phát → gia công → QC | Lệnh–lô, hàng đợi xưởng, QC được kết luận, xưởng chỉ cập nhật công đoạn | Tách lô lỗi, tái chế. Giữ định mức cũ theo lệnh. Đếm lô đạt. Cần bổ trợ tính nhu cầu vật tư. |
| Thương mại · nhập hàng và tồn, giữ → soạn → xuất | Đơn–dòng–kho, phiếu soạn theo kho, bán hàng xem khả dụng | Tranh chấp kiện cuối, hủy giải phóng đúng một lần. Quy tắc giữ mới cho đơn mới. Báo cáo tồn khả dụng cần sổ giao dịch. |
| Tuyển dụng · nhập vị trí, nhận hồ sơ → phỏng vấn → đề nghị | Ứng viên–lần ứng tuyển, lịch phỏng vấn, chỉ HR xem mức lương | Một người hai vị trí, rút một đơn. Sửa thang điểm giữ bản cũ. Đo thời gian theo vòng và quy tắc lưu hồ sơ. |
| Phê duyệt chi · nhập hạn mức, gửi → trưởng bộ phận → kế toán | Đề nghị–chứng từ–khoản chi, người gửi không tự duyệt | Đổi người duyệt, chuyển cấp, trả bổ sung. Giữ căn cứ hạn mức cũ, đo giờ chờ từng cấp. |
| Sửa chữa · nhập serial, tiếp nhận → báo giá → sửa → trả | Máy–phiếu–linh kiện, kỹ thuật xem lỗi, chủ máy thấy phiếu của mình | Máy quay lại, đổi chủ, bảo hành hết giữa chừng. Giữ chính sách tại lúc nhận, đo tỷ lệ tái sửa. |
| Marketing · nhập brief, nội dung và hình song song → khách duyệt | Chiến dịch–tài sản–phiên bản, khách xem bản chia sẻ, nội bộ giữ chi phí | Khách trả một tài sản, thu hồi liên kết, đổi checklist cho chiến dịch mới. Đếm vòng sửa theo bản. |

## Cách hình thành ứng dụng cần kiểm chứng

Mô tả hoặc mẫu → sơ đồ nháp → hỏi về đối tượng, quan hệ, quyền và ngoại lệ → xem trước sổ, biểu mẫu và việc theo vai → chạy với dữ liệu mẫu → so sánh thay đổi → người có quyền xuất bản. Có thể bắt đầu bằng thông tin nhập từ bảng nhưng người dùng phải xác nhận ý nghĩa.

1. **Mô hình khai báo** lưu ý nghĩa, định danh ổn định và mối quan hệ. **Giao diện theo schema** sinh trường và danh sách cơ bản. **Hiển thị động** cho xem ngay nhưng phải kiểm tra cấu hình trước khi chạy. **Sinh mã** phù hợp cho hợp đồng tích hợp có kiểu, dễ sinh xung đột nếu người dùng sửa trực tiếp đầu ra. **AI** chỉ gợi ý phần chưa rõ kèm nguồn, không tự cấp quyền, gộp người hay xuất bản. Ưu tiên thử cách kết hợp trước khi chọn công nghệ.
2. **Giới hạn suy luận.** Từ “kế toán xác nhận” có thể gợi ý một công việc, nhưng chưa biết ai chịu trách nhiệm cuối cùng, ngưỡng nào đủ hoặc tài khoản nào được xem. Người thiết kế xác nhận định danh, số lượng liên kết, người giữ sổ, quyền, ngoại lệ và tác động không thể đảo ngược. Thiếu thông tin nhạy cảm thì chặn xuất bản phần liên quan.
3. **Bảo toàn chỉnh sửa.** So sánh bản sinh cũ, bản sinh mới và chỉnh sửa của người dùng theo mã trường. Tự giữ thay đổi không xung đột. Đổi kiểu, xóa trường đang dùng hoặc cùng sửa một thuộc tính thì hiện từng xung đột. Quyền thực thi kiểm tra độc lập với bố cục. Dùng phiên bản cấu hình bất biến, thêm trường trước, kiểm chứng chuyển đổi rồi mới ngừng đọc cũ. Quay lại cấu hình trước không tự thu hồi tiền, thư đã gửi hoặc dữ liệu mới.
4. **Trình dựng.** Thử danh sách bước bằng ngôn ngữ nghiệp vụ cho nhánh ngắn, sơ đồ khi có nhiều nhánh, BPMN cho xuất và kiểm tra chuyên sâu. Trực tiếp BPMN tăng khả năng biểu đạt, đòi hỏi học cú pháp. Tập con hiện có giảm chi phí ban đầu nhưng phải kiểm vòng đọc–ghi. Mô hình riêng dễ nói theo nghiệp vụ, tốn chi phí ánh xạ và kiểm sai khác. Chưa quyết định nguồn sự thật. Không cho phép hai biểu diễn cùng chỉnh sửa độc lập.
5. **Thử nghiệm độc lập.** Chạy `rtk python3 docs/product-rediscovery/proof/records.py`. Bảy ca đạt trên SQLite trong bộ nhớ, gồm nhận diện mơ hồ, nhập lại và đổi chủ, học lại và hủy, lỗi giữa giao dịch, giữ thứ tự khi đổi nhãn, chặn xung đột và không cho sửa quyền qua bố cục. Không có xử lý đồng thời, Excel thật, máy thi hành quy trình, đa tổ chức hay kiểm thử giao dịch phân tán. Bài thử không chọn SQLite cho sản phẩm.
