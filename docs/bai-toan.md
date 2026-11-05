<!-- SPDX-License-Identifier: Apache-2.0 -->
# Bài toán và điểm mới

Hệ thống trả lời ba câu hỏi mà một Phòng Công tác sinh viên (CTSV) sẽ đặt ra.

**1. Nỗi đau cụ thể là gì?** Ngay cả trường đã số hóa vẫn còn hai khoảng trống. Thứ nhất, đăng ký trực tuyến nhưng giấy vẫn phải đến nhận bản in: HUTECH hướng dẫn "3 bước" đăng nhập, đăng ký, nhận giấy tại cơ sở đã chọn, bản giấy nhận "sau tối đa 02 ngày làm việc" [1]. Thứ hai, bên nhận (ngân hàng chính sách xã hội, Ban Chỉ huy quân sự phường) không có cách nào tự kiểm tra giấy thật hay giả, trong khi giấy tờ giả để trốn nghĩa vụ quân sự là có thật [2]; phía trường cũng phải kiểm tra từng hồ sơ bằng tay. Đã có trường đưa việc quản lý và tra cứu văn bằng, chứng chỉ lên hệ thống trực tuyến (Đại học Kinh tế Quốc dân [3]); dự án làm điều tương tự cho giấy xác nhận sinh viên, kèm kiểm chứng bằng mã QR.

**2. Có gì mới?**

1. **Giấy tờ kiểm chứng được:** giấy PDF có mã QR; quét là mở trang công khai báo *Hợp lệ*, *Hết hạn* hoặc *Đã thu hồi*, chỉ lộ họ tên viết tắt và 4 số cuối MSSV. Mỗi cấp và thu hồi là một dòng trong sổ chỉ thêm, nối chuỗi băm SHA-256, không sửa được. Mỗi giấy còn in và nhúng trong QR một *mốc sổ ghi* (số thứ tự và mã băm dòng cuối sổ lúc cấp), và trình duyệt người kiểm tra nhớ mốc đầu sổ lần quét trước; sổ bị viết lại thì trang báo *Không xác minh được* ([ADR 0008](adr/0008-moc-so-ghi.md)).
2. **AI sàng lọc chịu quản trị:** luật cứng (bảng DMN trên dữ liệu phòng ban) quyết định đủ điều kiện; AI đọc nội dung và tệp mà từng quy trình khai báo, chỉ nâng mức cảnh báo, không bao giờ tự duyệt hay từ chối; cán bộ CTSV quyết định.
3. **Một file BPMN là một dịch vụ mới:** form, danh mục và quyền khởi tạo sinh từ file, không sửa mã ([hướng dẫn](guides/them-quy-trinh.md)).

**3. Có dễ triển khai không?** Một lệnh cài (`./scripts/init-env.sh && docker compose up -d --wait`), nạp danh sách sinh viên từ CSV, có hướng dẫn đăng nhập bằng Google Workspace ([sso-google.md](guides/sso-google.md)) và quy trình mẫu cho CTSV. Đối tượng là các trường nhỏ, cao đẳng không có đội IT: hệ thống HEMIS của Bộ đã quản lý 470 cơ sở đào tạo, nhưng nhiều trường vẫn duy trì các hệ thống rời rạc, và mô hình dùng chung nền tảng giữa các trường chưa phát triển mạnh [4]. Cùng lõi này chạy được cả trường học lẫn doanh nghiệp.

Nguồn (truy cập 26/10/2026):

1. HUTECH, [Hướng dẫn 3 bước thực hiện giấy xác nhận sinh viên trực tuyến](https://www.hutech.edu.vn/homepage/tin-hutech/14627824-huong-dan-3-buoc-thuc-hien-giay-xac-nhan-sinh-vien-truc-tuyen).
2. Tuổi Trẻ TP.HCM, [video về giấy tờ giả dùng để trốn nghĩa vụ quân sự](https://www.facebook.com/tuoitreTPHCMyeunuoc/videos/1039239621581382/) (Facebook).
3. Đại học Kinh tế Quốc dân, [Hệ thống quản lý văn bằng chứng chỉ](https://vbcc.neu.edu.vn/).
4. Nguyễn Duy Hiệu, [Chuyển đổi số trong các trường đại học công lập: Thực trạng và giải pháp](https://nghiencuu.tapchikinhtetaichinh.vn/chuyen-doi-so-trong-cac-truong-dai-hoc-cong-lap-thuc-trang-va-giai-phap-170527.html), Tạp chí Kinh tế - Tài chính (470 cơ sở trên HEMIS, bảng 1, và hai nhận định trích từ bài này).

Phạm vi và quyết định thiết kế: [docs/superpowers/specs/2026-10-26-xac-nhan-sinh-vien-design.md](superpowers/specs/2026-10-26-xac-nhan-sinh-vien-design.md).
