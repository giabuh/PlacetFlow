# Giữ được bao nhiêu từ màn hình quy trình hiện tại?

**Ngày 21-12-2026 · D07 PROPOSED.** [Mở bản tương tác](prototype/studio.html) bằng Chrome trên máy tính. Màn hình đầu tiên mở sẵn bước **Xác nhận học phí**. Đây là một bản thử độc lập của trình thiết kế. Dữ liệu của các [bản thử khác](prototype/ghi-danh.html) được giữ riêng.

## Nhận định

Nên phát triển tiếp trải nghiệm người dùng đã có ở khung vẽ và thử đơn giản hóa cấu hình ngay trên sơ đồ thật. **Giữ thao tác, giữ mã và giữ kiến trúc là ba quyết định riêng.** Khung vẽ xử lý tốt một số thao tác đã kiểm tra. Chưa có bằng chứng một trưởng vận hành mới dùng cũng thấy dễ. Cần quan sát họ tự thiết kế.

Mình ưu tiên dựng một quy trình đến tận màn hình nhân viên trước. Khi vẽ từng bước, xác định luôn thông tin cần đọc, được sửa, ai có quyền thực hiện và kết quả nào được ghi. Dùng dữ liệu giả để bàn giao diện. Sau khi thống nhất phạm vi triển khai mới nối backend thật. Thiết kế chi tiết toàn bộ các trang lúc này sẽ tốn công nếu cách dùng chung học viên và phân quyền thay đổi. Làm hết frontend rồi mới xét dữ liệu cũng dễ dẫn tới sửa lớn.

### Thử trên cùng một sơ đồ

1. Chọn **Xem trước bước**. Kế toán thấy học phí 2.400.000 ₫. Đóng rồi đổi **Ai thực hiện?** sang **Giáo vụ**. Bảng cấu hình cảnh báo thiếu thông tin. Xem trước lần nữa để kiểm tra số tiền đã ẩn. Đây là quy ước mô phỏng sau bước tiếp nhận. Người nhập ban đầu vẫn điền học phí.
2. Chọn **Hoàn tác**. Nhấp đúp **Xác nhận học phí** để mở cửa sổ cũ. Tắt **Cho phép từ chối**, đóng cửa sổ, về **Cơ bản**. Nhánh từ chối và đường nối biến mất. Hoàn tác khôi phục cả hai. Kéo **Nhập thông tin** vào một đường nối, quan sát bước mới rồi hoàn tác.
3. Bấm **Chạy thử**. Thử duyệt để chọn lớp, sau đó chạy lại và thử từ chối. Chọn **Tạo mới** để tự vẽ hoặc dùng **Mô tả cho AI → Nghiệm thu → Xem đề xuất**. Kiểm tra đề xuất trước khi mở trong trình chỉnh sửa. Chỉ lưu một bản nháp cục bộ. Có thể hoàn tác việc thay sơ đồ trong phiên. Dùng dữ liệu giả.

Bài thử tự dựng tạo sẵn hai mốc bắt đầu và kết thúc. Đường mô tả nhận ba mẫu ngoại tuyến với một số biến thể từ ngữ, không gọi mô hình AI. Ca nghiệm thu chỉ minh họa bàn giao và quyết định của khách. Chưa kiểm chứng hai nhánh QA và PM trên cùng một phiên bản như trong [ca đầy đủ](08_SCENARIOS.md).

## Bằng chứng từ mã và thử nghiệm

Nguồn là nhánh dev tại `12fcfe109b83f3e3b19d9b53979026189c041841`. Báo cáo [đánh giá hệ thống](03_CURRENT_SYSTEM_AUDIT.md) trước đó lấy main làm mốc. Hai mốc khác nhau.

| Thành phần | Căn cứ và kết quả | Đề xuất |
|---|---|---|
| Khung vẽ | `app/web/src/features/canvas/Canvas.vue:923–929` nối khung vẽ với các sự kiện. `components/CanvasBoard.vue:91,226–242,679–725` nhận sơ đồ, phát thao tác, hỗ trợ kéo thả và điều khiển khung nhìn. [Lớp kết nối](prototype/studio/bridge.tsx) dùng chính thành phần Vue này. | Giữ cách tương tác, tận dụng mã hiện có khi so sánh. Cần đo thêm cảm ứng, bàn phím, sơ đồ lớn và nhiều lựa chọn. |
| Bản nháp | `model/graph-state.ts:20–47,90–133` quản lý chọn, sửa, hoàn tác và thay cả sơ đồ. [React](prototype/studio/main.tsx) và Vue cùng đọc một trạng thái. | Dùng một lịch sử cho cả hai bảng. Thay đổi từ Vue phản ánh sang React và ngược lại. Chưa chứng minh tính tương thích lâu dài khi đổi mô hình dữ liệu. |
| Cấu hình | `components/Inspector.vue:76–96` mở thiết lập theo từng loại bước. `forms/ApprovalForm.vue:85–132` xử lý nhóm, tra cứu, quy tắc, quyết định và xác thực. | Đưa tên, người làm, hướng dẫn, kết quả và thông tin nhìn thấy lên bảng cơ bản. Giữ cấu hình đặc biệt trong Nâng cao. Khóa lựa chọn một nhóm khi đang dùng nhiều nhóm hoặc gán động, tránh âm thầm ghi đè. |
| Sổ và lịch sử | `app/sql/001_app.sql:4–17` gắn đề nghị với mã lần chạy. `app/server/sources/lookup.ts:39–53` từ chối nhiều dòng cho một lần tra đơn trị. `app/sql/002_silos.sql` đã có hồ sơ riêng trong các nguồn mẫu. | Giữ phép tra đơn trị. Kiểm chứng thêm cách người dùng tự định nghĩa sổ học viên và danh sách các lượt theo quan hệ. Một mã học viên có thể có nhiều lượt. |
| Phân quyền | `app/server/workflow/ownership.ts:9–12` kiểm quyền quản lý quy trình. [Quy tắc xem thử](prototype/studio/model.ts) giới hạn trường mẫu theo vai. | Máy chủ phải phân biệt ai nhận việc, ai được xem từng trường và ai được mở rộng quyền. Màn hình ẩn số tiền chưa chứng minh thi hành D03. |
| Chạy thử | `Canvas.vue:369,513–514` gọi các API kiểm tra và chạy thử. [Trình mô phỏng](prototype/studio/simulation.tsx) chỉ đi theo đường nối cục bộ. | Chặn chạy các kiểu khối chưa hỗ trợ, vòng lặp, hẹn giờ và một số thiết lập đặc biệt. Phải đối chiếu bộ máy thật trước triển khai. |

Đường dẫn ngắn trong ba dòng đầu tính từ `app/web/src/features/canvas/`. Bản dựng chứa mã từ **46 tệp Vue và 45 tệp TypeScript** trong thư mục này. [Cách đếm](prototype/studio/vite.config.mts) lấy các module có mã được xuất, bỏ hậu tố truy vấn và trùng đường dẫn. Không dùng số tệp để ước tính phần trăm tái sử dụng, phạm vi kiểm thử hay chi phí tiết kiệm.

## So sánh cùng một việc cần làm

| Hướng | Người thiết kế sẽ thấy gì? | Tác động lâu dài |
|---|---|---|
| B · Sửa trực tiếp trong Vue | Cùng thao tác, bảng đơn giản hơn có thể viết bằng Vue | Đáng ưu tiên so sánh nếu đa phần màn hình cũ còn phù hợp. Ít công kết nối nhất cho riêng trình dựng. Cần kiểm chứng khả năng thêm sổ và quyền qua cấu hình. |
| D · React dùng lại khung Vue trong thử nghiệm này | Giữ thao tác trực tiếp, có thể chuyển qua lại giữa hai bảng trên một bước | Thử nhanh các màn hình mới theo D05. Nếu duy trì cả hai framework phải trả chi phí gói tải, vòng đời, giao diện, phím tắt và kiểm thử. Chưa đề nghị dùng lâu dài. |
| D · Thay khung bằng React thuần | Có thể giữ thiết kế và hành vi nếu tái hiện đúng | Đồng nhất frontend về sau. Phải xây lại và kiểm tra kéo để chèn, thao tác nhóm, ghi chú, đường nối, thu phóng và hoàn tác. Chưa có bằng chứng lợi ích đủ lớn. |

D04 đã đổi ngày 21-12-2026. Ưu tiên cải tiến trình dựng trong ứng dụng hiện tại. Kiểm chứng trang học viên và trang hợp đồng từ cấu hình, khả năng giữ quyền và lịch sử. Các phương án D trong bảng chỉ dùng để đối chiếu.

## Những điểm phải đối chiếu qua một lượt đăng ký

| Thao tác | Điều phải thấy trên màn hình | Điều phía máy chủ cần chứng minh khi được phép thử tích hợp |
|---|---|---|
| Tìm HV-017 và đăng ký A2 | Một học viên, còn lịch sử A1 | Tạo đúng một lượt mới dù gửi lại. Không dùng tên hay số điện thoại làm khóa duy nhất. |
| Giao việc thu phí | Kế toán thấy số tiền, giáo vụ nhận trạng thái đủ điều kiện | Trả đúng dữ liệu theo vai hiện tại kể cả khi mở liên kết trực tiếp. Không cấp quyền đọc chỉ vì đổi người nhận. |
| Thêm cột học phí cho giáo vụ | Thấy ai được mở quyền và ai phải duyệt | Giữ nháp theo D03, xét lại đúng phiên bản khi phê duyệt. |
| Đổi tên trường và sửa quy trình | Giữ tùy chỉnh và giải thích thay đổi trước khi áp dụng | Hồ sơ đang chạy theo phiên bản cũ không mất dữ liệu, có cách xử lý xung đột và phục hồi. |

Đây là ngưỡng kiểm chứng tiếp theo. Bản này chỉ thử giao diện và trạng thái cục bộ. Chưa làm sổ nghiệp vụ, kiểm tra quyền máy chủ, quản lý phiên bản thật, gọi dịch vụ hoặc xuất bản.

## Tái lập và giới hạn

Từ thư mục gốc có commit trên, dùng Node 22.23.1 và npm 10.9.8. Lệnh dựng lấy bản sao Git trong thư mục tạm, cài phụ thuộc theo hai tệp khóa, kiểm kiểu rồi đóng gói thành tệp HTML tự chứa. Không thay đổi ứng dụng hiện tại. Cần truy cập kho npm để dựng lần đầu. Đặt `PLAYWRIGHT_PATH` trỏ tới gói Playwright và `CHROME_PATH` trỏ tới trình duyệt nếu chưa có trong môi trường mặc định.

~~~bash
rtk bash docs/product-rediscovery/prototype/studio/build.sh
rtk node docs/product-rediscovery/prototype/studio/verify.cjs docs/product-rediscovery/prototype/studio.html
~~~

Lệnh thứ nhất in đường dẫn mới ở dòng cuối. Để kiểm tra bản vừa dựng, thay đối số HTML của lệnh thứ hai bằng đường dẫn đó. [Bộ kiểm tra](prototype/studio/verify.cjs) chạy Chrome ngoại tuyến. Kiểm tra chia sẻ trạng thái hai chiều, hoàn tác, tải lại bản nháp, kéo bước vào giữa đường nối, di chuyển bước, ghi chú, thêm trường, hai nhánh duyệt, dừng chạy khi bật xác thực chưa hỗ trợ, hủy đề xuất và mở các ví dụ. Các chiều rộng 1440, 1280, 1024, 768, 390 và 320 px. Các kích thước nhỏ kiểm tra xem trước, chạy, mở đề xuất và tràn ngang. Chưa dùng thiết bị cảm ứng hoặc trình đọc màn hình thật. Vite cảnh báo gói JavaScript lớn hơn 500 kB. Tệp đơn phục vụ trao đổi ngoại tuyến, chưa đo tải thực tế của ứng dụng.
