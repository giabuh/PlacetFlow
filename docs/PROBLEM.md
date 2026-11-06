<!-- SPDX-License-Identifier: Apache-2.0 -->
# Bài toán và điểm mới

Hệ thống trả lời ba câu hỏi mà một doanh nghiệp đặt ra trước khi đưa thủ tục nội bộ lên máy.

**1. Nỗi đau cụ thể là gì?**

- **Thủ tục liên phòng ban không ai nhìn thấy trọn vẹn.** Một đề nghị tạm ứng hay mua sắm đi qua người gửi, trưởng phòng, kế toán, ban giám đốc bằng giấy hoặc email; người gửi không biết hồ sơ đang chờ ai, người duyệt phải tự đi hỏi dữ liệu ở phòng khác.
- **Mỗi thủ tục mới cần một phần mềm mới.** Muốn số hóa thêm một thủ tục thì phải nhờ đội IT viết biểu mẫu, luồng duyệt và báo cáo riêng; tổ chức nhỏ không có đội IT thì giữ giấy.
- **Giấy tờ phát ra không tự kiểm chứng được.** Bên nhận giấy xác nhận, phiếu phê duyệt chỉ có thể tin con dấu hoặc gọi điện hỏi lại.

Ví dụ cài sẵn trong bản demo: trường đại học. Ngay cả trường đã số hóa vẫn còn hai khoảng trống. Thứ nhất, đăng ký trực tuyến nhưng giấy vẫn phải đến nhận bản in: HUTECH hướng dẫn "3 bước" đăng nhập, đăng ký, nhận giấy tại cơ sở đã chọn, bản giấy nhận "sau tối đa 02 ngày làm việc" [1]. Thứ hai, bên nhận (ngân hàng chính sách xã hội, Ban Chỉ huy quân sự phường) không có cách nào tự kiểm tra giấy thật hay giả, trong khi giấy tờ giả để trốn nghĩa vụ quân sự là có thật [2]; phía trường cũng phải kiểm tra từng hồ sơ bằng tay. Đã có trường đưa việc quản lý và tra cứu văn bằng, chứng chỉ lên hệ thống trực tuyến (Đại học Kinh tế Quốc dân [3]); bản demo làm điều tương tự cho giấy xác nhận sinh viên, kèm kiểm chứng bằng mã QR.

**2. Có gì mới?**

1. **Một quy trình là một dịch vụ, không viết mã:** người vận hành vẽ quy trình trên khung vẽ (hoặc nhờ AI vẽ từ lời mô tả), chạy thử và qua bộ kiểm tra trước khi triển khai; biểu mẫu, danh mục và quyền gửi sinh từ quy trình ([ADD_A_PROCESS.md](guides/ADD_A_PROCESS.md)). Nhóm đã vẽ thử quy trình "Đề nghị tạm ứng" của một doanh nghiệp ngày 05/11/2026: tạo đơn vị Kế toán ngay trên giao diện, chuyển Trưởng phòng hoặc Ban giám đốc duyệt theo số tiền, rồi chạy các vòng gửi, duyệt, bổ sung, từ chối, cấp phiếu và quét QR kiểm chứng mà không sửa mã. Lần thử đó tìm ra một lỗi (bước Kế toán bị bỏ qua khi không chuyển cấp), đã sửa; các giới hạn còn lại ghi ở [LIMITATIONS.md](LIMITATIONS.md).
2. **Văn bản kiểm chứng được:** văn bản PDF có mã QR; quét là mở trang công khai báo *Hợp lệ*, *Hết hạn* hoặc *Đã thu hồi*, chỉ lộ họ tên viết tắt và 4 ký tự cuối của mã người nhận. Mỗi lần cấp và thu hồi là một dòng trong sổ chỉ thêm, nối chuỗi băm SHA-256. Mỗi văn bản còn in và nhúng trong QR một *mốc sổ ghi* (số thứ tự và mã băm dòng cuối sổ lúc cấp), và trình duyệt người kiểm tra nhớ mốc đầu sổ lần quét trước; sổ bị viết lại thì trang báo *Không xác minh được* ([ADR 0008](adr/0008-moc-so-ghi.md)).
3. **AI sàng lọc chịu quản trị:** luật cứng (bảng DMN trên dữ liệu phòng ban) quyết định đủ điều kiện; AI đọc nội dung và tệp mà từng quy trình khai báo, chỉ nâng mức cảnh báo, không bao giờ tự duyệt hay từ chối; người duyệt quyết định.

4. **Đồ thị tri thức nối dữ liệu các phòng:** mỗi phòng giữ hồ sơ riêng; đồ thị nối chúng bằng khóa chính xác thành một bức tranh cho cả tổ chức. Trước khi duyệt một khoản chi, người duyệt thấy khoản đó tốn bao nhiêu ngân sách, các tiền lệ, những dấu hiệu cần kiểm tra và chi phí kéo theo, mỗi mục kèm căn cứ. Đồ thị và các dòng nguồn ở lại máy chủ của tổ chức. LLM không truy vấn đồ thị; nó chỉ nhận chữ của các yếu tố (có thể gồm tên nhà cung cấp và nhân viên) để diễn đạt câu tóm tắt. Với `LLM_PROVIDER=anthropic` (mặc định) chữ đó tới Anthropic; với `LLM_PROVIDER=ollama` không có gì rời khỏi máy chủ ([AI_EVALUATION.md](AI_EVALUATION.md#tóm-tắt-tác-động-đồ-thị-tri-thức)).

**3. Có dễ triển khai không?** Một lệnh dựng cả hệ thống (`./scripts/up.sh`). Tổ chức khác dùng chế độ sạch (`./scripts/init-env.sh --sach "<Tên đơn vị>"`): không dữ liệu mẫu, tự đặt tên tổ chức và từ ngữ, nạp danh sách nhân sự từ CSV ([DEPLOY_FOR_ORGANIZATION.md](guides/DEPLOY_FOR_ORGANIZATION.md)), đăng nhập bằng Google Workspace ([SSO_GOOGLE.md](guides/SSO_GOOGLE.md)). Đối tượng là tổ chức nhỏ không có đội IT. Ở khối trường học, hệ thống HEMIS của Bộ đã quản lý 470 cơ sở đào tạo, nhưng nhiều trường vẫn duy trì các hệ thống rời rạc, và mô hình dùng chung nền tảng giữa các trường chưa phát triển mạnh [4].

Nguồn (truy cập 26/10/2026):

1. HUTECH, [Hướng dẫn 3 bước thực hiện giấy xác nhận sinh viên trực tuyến](https://www.hutech.edu.vn/homepage/tin-hutech/14627824-huong-dan-3-buoc-thuc-hien-giay-xac-nhan-sinh-vien-truc-tuyen).
2. Tuổi Trẻ TP.HCM, [video về giấy tờ giả dùng để trốn nghĩa vụ quân sự](https://www.facebook.com/tuoitreTPHCMyeunuoc/videos/1039239621581382/) (Facebook).
3. Đại học Kinh tế Quốc dân, [Hệ thống quản lý văn bằng chứng chỉ](https://vbcc.neu.edu.vn/).
4. Nguyễn Duy Hiệu, [Chuyển đổi số trong các trường đại học công lập: Thực trạng và giải pháp](https://nghiencuu.tapchikinhtetaichinh.vn/chuyen-doi-so-trong-cac-truong-dai-hoc-cong-lap-thuc-trang-va-giai-phap-170527.html), Tạp chí Kinh tế - Tài chính (470 cơ sở trên HEMIS, bảng 1, và hai nhận định trích từ bài này).
