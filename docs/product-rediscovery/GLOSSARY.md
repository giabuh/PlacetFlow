# PlacetFlow

Từ vựng dùng trong các buổi khám phá cách doanh nghiệp tổ chức công việc.

## Thuật ngữ

**Quy trình** là cách doanh nghiệp quy định các bước, trách nhiệm và điều kiện để đạt một kết quả có thể lặp lại.
_Tránh dùng_ “quy trình” để chỉ riêng một lần đăng ký.

**Lần chạy** là một lần thực hiện **quy trình** cụ thể, có thời điểm bắt đầu và diễn biến riêng.

**Công việc** là phần việc giao cho một người hoặc nhóm chịu trách nhiệm. Một **lần chạy** có thể phát sinh nhiều công việc.

**Biểu mẫu** là cách thu thập hoặc hiển thị thông tin tại một thời điểm trong công việc.
_Tránh dùng_ “biểu mẫu” để chỉ toàn bộ thông tin lâu dài về một học viên.

**Sổ học viên** là nơi trung tâm quản lý thông tin chính thức của từng học viên, kể cả khi họ không tham gia khóa nào.

**Lượt đăng ký** là việc một học viên đăng ký một khóa cụ thể. Một học viên có thể có nhiều lượt đăng ký.
_Tránh dùng_ “học viên mới” khi người cũ mua thêm khóa.

**Bản nháp quy trình** là phiên bản người thiết kế đang chỉnh sửa. Chạy thử bản nháp không tạo lượt nghiệp vụ thật.

**Người thực hiện** là người hoặc nhóm được giao một bước. Việc giao bước không tự quyết định người đó được đọc hay sửa những trường nào.

**Loại khối (node type)** là một khả năng có thể dùng lại trong nhiều **quy trình**, chẳng hạn gửi thông báo.

**Bước (node)** là một lần đặt **loại khối** vào **quy trình** với mục đích cụ thể. Gửi xác nhận đăng ký và gửi nhắc lịch có thể dùng cùng một loại khối.

**Trang** là nơi một nhóm người xem thông tin hoặc thực hiện công việc. Một **trang** có thể chứa nhiều **biểu mẫu**.

**Gói quy trình** là nội dung được chia sẻ để đơn vị khác có thể dùng lại **quy trình**, kèm thông tin về các **loại khối** cần có.
_Tránh dùng_ “công khai quy trình” cho cả việc chia sẻ gói trên Hub và việc cho khách sử dụng một trang.

**Quản trị viên** là người được doanh nghiệp giao quyền thiết kế hoặc thay đổi **quy trình** và **trang** trong phạm vi phụ trách.

**Thành phần giao diện** là một phần có thể dùng lại trên nhiều **trang**, chẳng hạn bảng lịch học hoặc ô chọn lớp.
_Tránh dùng_ “bước” cho phần tử chỉ có chức năng hiển thị.

**Tùy chỉnh cục bộ** là thay đổi mà một đơn vị áp dụng riêng cho bản **gói quy trình** hoặc **trang** của mình.

**Sổ dữ liệu** là tập hợp các hồ sơ cùng loại mà doanh nghiệp quản lý qua nhiều **quy trình** và **lần chạy**. Ví dụ, một **sổ học viên** dùng chung cho ghi danh và hoàn tiền.

**Sự kiện kích hoạt** là sự kiện có thể bắt đầu một **lần chạy**, chẳng hạn khách gửi biểu mẫu hoặc đến ngày lập báo cáo.

**Quy trình con** là **quy trình** được một **quy trình** khác gọi để hoàn thành một phần công việc và có thể trả về kết quả.

**Chủ đề giao diện (theme)** là bộ quy tắc trình bày dùng chung cho các **trang** đã xuất bản của đơn vị.

**Lịch chạy** là quy định về thời điểm bắt đầu các **lần chạy** tự động của một **quy trình**.

**Bản phát hành nội bộ** là phiên bản mà **quản trị viên** đưa vào sử dụng trong doanh nghiệp.
_Tránh dùng_ “đăng lên Hub” để chỉ việc đưa một phiên bản vào vận hành tại doanh nghiệp.

**Chuyển phiên bản** là việc đưa một **lần chạy** đang xử lý sang **bản phát hành nội bộ** khác sau khi kiểm tra tính tương thích.

**Ứng dụng (Application)** là tập hợp **sổ dữ liệu**, **trang**, **quy trình** và quyền phục vụ một mục đích nghiệp vụ. Một ứng dụng có thể bắt đầu từ một sổ duy nhất.

**Khối quy trình** là **loại khối** được tạo từ một **quy trình** có đầu vào và kết quả xác định để dùng lại trong quy trình khác.
_Tránh dùng_ “nhóm bước” khi muốn nói đến một quy trình được gọi lại.

**Điểm kích hoạt (Trigger)** là nơi tiếp nhận một **sự kiện kích hoạt**, xác định quyền khởi chạy và chuyển dữ liệu vào **quy trình**. Một quy trình có thể có nhiều điểm kích hoạt.

**Plugin** là gói mở rộng có thể cung cấp một hoặc nhiều **loại khối** cho người thiết kế sử dụng.

**Kết nối** là cách doanh nghiệp cấp cho **quy trình** quyền sử dụng một tài khoản hoặc nguồn dữ liệu đã cấu hình. Nhiều quy trình có thể dùng chung một kết nối.
_Tránh dùng_ “kết nối” để chỉ đường nối giữa các **bước** trên sơ đồ.

**Ánh xạ dữ liệu** là cách người thiết kế chỉ định nguồn giá trị cho từng đầu vào của một **bước**, chẳng hạn lấy địa chỉ người nhận từ kết quả tra cứu khách hàng.

**Chạy mô phỏng** là cách thử **quy trình** bằng kết quả mẫu, không gửi thông báo hay ghi dữ liệu nghiệp vụ thật.

**Trang độc lập** là **trang** có thể mở mà không cần nhận một **công việc** cụ thể, chẳng hạn bảng tổng quan hoặc danh sách học viên.

**Rà soát ảnh hưởng** là việc kiểm tra những **trang**, **thành phần giao diện** và quyền bị tác động bởi một thay đổi trước khi xuất bản.

**Xung đột chặn xuất bản** là thay đổi chưa được xử lý có thể khiến ứng dụng hoạt động sai hoặc cấp quyền vượt phạm vi cho phép.

**Nhóm bước** là tập hợp các **bước** được sắp xếp cùng nhau để dễ đọc và chỉnh sửa sơ đồ. Thu gọn nhóm giữ nguyên cách chạy của **quy trình**.

**Xuất bản có chọn lọc** là việc đưa các thay đổi đã chọn cùng những phần phụ thuộc bắt buộc vào một **bản phát hành nội bộ**, trong khi các bản nháp khác vẫn được giữ riêng.

**Trang tự sinh** là **trang** PlacetFlow dựng từ các bước và trường của **quy trình** khi **quản trị viên** chưa chỉnh gì. Trang tự sinh luôn đi theo quy trình.

**Trang tùy chỉnh** là **trang** đã được **quản trị viên** sửa. Bản lưu chỉ ghi phần đã sửa, phần còn lại vẫn lấy từ **quy trình**.

**Hồ sơ** là một **lần chạy** nhìn từ phía nhân viên, kèm dữ liệu đã nhập và bước đang chờ.

**Đối tượng** là tên gọi của **hồ sơ** trong một **ứng dụng**, chẳng hạn học viên, lô hàng, ứng viên.

**Vị trí nhóm (slot)** là tên vai trò mà một **gói** cần, chưa gắn với nhóm nào. Người cài đặt chọn nhóm trong đơn vị cho từng vị trí.
