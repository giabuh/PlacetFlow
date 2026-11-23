<!-- SPDX-License-Identifier: Apache-2.0 -->
# Bài toán và điểm mới

Mỗi chữ ký đều có căn cứ. Đó là điều hệ thống này cố làm được cho một khoản chi: nhiều tháng sau, người ta hỏi được *ai đã duyệt, theo Điều nào của quy chế, trên những số liệu nào*, và có một tờ giấy trả lời.

## 1. Nỗi đau: duyệt xong, vài tháng sau không ai chứng minh được vì sao

Một đề nghị mua sắm 25 triệu đồng đi qua người gửi, trưởng phòng, đôi khi cả ban giám đốc, bằng giấy, email hoặc tin nhắn. Lúc duyệt, người duyệt biết ngân sách phòng còn bao nhiêu và quy chế cho phép mình duyệt tới mức nào. Vài tháng sau, khi kế toán đối chiếu hoặc cơ quan thuế kiểm tra, những điều đó không còn ở đâu cả: quy chế đã sửa, con số ngân sách đã đổi, người duyệt đã quên.

Hồ sơ chi tiêu không có quy chế, quyết định hay hồ sơ nội bộ đi kèm thì khó bảo vệ khi bị thanh tra thuế (einvoice.vn, 06/07/2026 [5]). Chứng từ kế toán phải lưu ít nhất 10 năm, tài liệu dùng cho quản lý, điều hành ít nhất 5 năm (Điều 41 Luật Kế toán 2015 [6]); thời hạn lưu dài hơn nhiều so với thời gian một người còn nhớ vì sao mình đã ký.

Đó cũng là một lý do khiến nhiều doanh nghiệp nhỏ chưa muốn đưa thủ tục lên phần mềm. Số liệu khảo sát (trích qua báo, không phải số đo của nhóm):

- 48,8% doanh nghiệp tham gia khảo sát đã từng dùng một số giải pháp chuyển đổi số rồi không dùng nữa. Báo cáo thường niên chuyển đổi số doanh nghiệp 2022 của Cục Phát triển doanh nghiệp và dự án USAID LinkSME, trích qua Báo Đầu tư, 17/02/2023 [7].
- Rào cản được nêu: chi phí đầu tư 60,1%, thay đổi thói quen kinh doanh 52,3%, thiếu nhân sự nội bộ 52,3%, lo lộ dữ liệu cá nhân 23,4%. Báo cáo "Chuyển đổi số doanh nghiệp 2021: Rào cản và nhu cầu chuyển đổi số", trích qua Mekong ASEAN, 20/07/2022 [8].

Từ đó hệ thống đặt ra bốn yêu cầu: chạy được trên máy chủ của chính doanh nghiệp bằng phần mềm nguồn mở (chi phí, dữ liệu ở lại), thêm thủ tục không cần đội lập trình, dùng bằng thói quen đã có (hộp việc, duyệt, in giấy), và để lại bằng chứng.

## 2. Câu trả lời: Tờ căn cứ

Mỗi quyết định duyệt, từ chối hoặc yêu cầu bổ sung của một quy trình chi được niêm phong trong sổ ghi chỉ thêm, cùng với:

- **Người quyết định**, vào lúc nào, quyết định gì;
- **Số liệu người đó đã thấy**: mức tác động, ngân sách đã dùng và đang chờ, các yếu tố cần lưu ý, phiên bản đồ thị tri thức;
- **Các Điều khoản mà quy trình thực thi lúc quyết định** (mục *Căn cứ quy chế*): tên quy chế, phiên bản, Điều, nội dung, và bước hoặc dòng luật thực thi Điều đó.

Trang hồ sơ này in được thành một tờ, **Tờ căn cứ quyết định**, có mã QR mở lại hồ sơ trong hệ thống (cần đăng nhập, không có địa chỉ công khai). Ba điều tờ này **không** khẳng định:

- Nó liệt kê các Điều khoản mà quy trình thực thi, không nói dòng luật nào đã khớp với riêng đề nghị đó.
- Sổ ghi cho thấy hồ sơ **không bị sửa** sau khi niêm phong; nó không cho thấy quyết định là đúng.
- Nó không thay ý kiến của luật sư hay kế toán về việc một khoản chi có hợp lệ hay không.

Hồ sơ niêm phong trước khi có mục căn cứ quy chế vẫn mở và kiểm tra được, kèm dòng báo rõ điều đó.

## 3. Điều làm cho Tờ căn cứ có thật

1. **Quy chế nối với luật chạy được.** Quy chế nội bộ được tách thành từng Điều; mỗi Điều nối với dòng luật DMN hoặc bước duyệt thực thi nó, do một người xác nhận. Đăng phiên bản mới thì các liên kết bị ảnh hưởng chuyển sang *Cần xem lại*, và **Mô phỏng thay đổi** cho biết, trên các đề nghị năm nay, bao nhiêu đề nghị đổi cấp duyệt trước khi triển khai. Bản cài mẫu có sẵn quy chế 6 Điều và 8 liên kết đã xác nhận.
2. **Quy trình mới không viết mã.** Người vận hành vẽ quy trình trên khung vẽ (hoặc nhờ AI vẽ từ lời mô tả), chạy thử và qua bộ kiểm tra trước khi triển khai; biểu mẫu, danh mục và quyền gửi sinh từ quy trình ([ADD_A_PROCESS.md](guides/ADD_A_PROCESS.md)). Nhóm đã vẽ thử quy trình "Đề nghị tạm ứng" của một doanh nghiệp ngày 05/11/2026: tạo đơn vị Kế toán ngay trên giao diện, chuyển Trưởng phòng hoặc Ban giám đốc duyệt theo số tiền, rồi chạy các vòng gửi, duyệt, bổ sung, từ chối, cấp phiếu và quét QR kiểm chứng mà không sửa mã. Lần thử đó tìm ra một lỗi (bước Kế toán bị bỏ qua khi không chuyển cấp), đã sửa; các giới hạn còn lại ghi ở [LIMITATIONS.md](LIMITATIONS.md).
3. **Giấy tờ phát ra kiểm chứng được.** Phiếu phê duyệt, giấy xác nhận là PDF có mã QR; quét là mở trang công khai báo *Hợp lệ*, *Hết hạn* hoặc *Đã thu hồi*, chỉ lộ họ tên viết tắt và 4 ký tự cuối của mã người nhận. Mỗi lần cấp và thu hồi là một dòng trong sổ chỉ thêm, nối chuỗi băm SHA-256. Mỗi văn bản còn in và nhúng trong QR một *mốc sổ ghi*, và trình duyệt người kiểm tra nhớ mốc đầu sổ lần quét trước; sổ bị viết lại thì trang báo *Không xác minh được* ([ADR 0008](adr/0008-moc-so-ghi.md)). Giấy chưa có chữ ký số ([LIMITATIONS.md](LIMITATIONS.md)).
4. **Đồ thị tri thức nối dữ liệu các phòng.** Mỗi phòng giữ hồ sơ riêng; đồ thị nối chúng bằng khóa chính xác thành một bức tranh cho cả tổ chức. Trước khi duyệt một khoản chi, người duyệt thấy khoản đó tốn bao nhiêu ngân sách, các tiền lệ, những dấu hiệu cần kiểm tra và chi phí kéo theo, mỗi mục kèm căn cứ. Đồ thị và các dòng nguồn ở lại máy chủ của tổ chức.
5. **AI chịu quản trị.** Luật cứng (bảng DMN trên dữ liệu phòng ban) quyết định cấp duyệt và đủ điều kiện; AI chỉ nâng mức cảnh báo, không tự duyệt hay từ chối; người duyệt quyết định. **Mô hình AI mặc định chạy trên máy chủ (Ollama), không có gì rời khỏi máy chủ.** LLM không truy vấn đồ thị; nó chỉ nhận chữ của các yếu tố (có thể gồm tên nhà cung cấp và nhân viên) để diễn đạt câu tóm tắt. Chỉ khi người vận hành bật AI ngoài (`LLM_PROVIDER=anthropic` kèm `ANTHROPIC_API_KEY`, hoặc `LLM_PROVIDER=openai` kèm khóa của dịch vụ chuẩn OpenAI) thì chữ đó tới nhà cung cấp đã chọn ([AI_EVALUATION.md](AI_EVALUATION.md#tóm-tắt-tác-động-đồ-thị-tri-thức)). Các số đo công bố được đo bằng Claude Haiku; mô hình tại chỗ chưa được đo trên mọi bộ.

Bốn nguyên lý kỹ thuật của đề và nơi từng nguyên lý được thể hiện trong repository: [ARCHITECTURE.md](ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề).

## 4. Ví dụ thứ hai: trường đại học

Bộ mẫu trường đại học (giấy xác nhận sinh viên, đề cương, tờ trình) cho thấy cùng lõi chạy cho một ngành khác. Ngay cả trường đã số hóa vẫn còn hai khoảng trống. Thứ nhất, đăng ký trực tuyến nhưng giấy vẫn phải đến nhận bản in: HUTECH hướng dẫn "3 bước" đăng nhập, đăng ký, nhận giấy tại cơ sở đã chọn, bản giấy nhận "sau tối đa 02 ngày làm việc" [1]. Thứ hai, bên nhận (ngân hàng chính sách xã hội, Ban Chỉ huy quân sự phường) không có cách nào tự kiểm tra giấy thật hay giả, trong khi giấy tờ giả để trốn nghĩa vụ quân sự là có thật [2]; phía trường cũng phải kiểm tra từng hồ sơ bằng tay. Đã có trường đưa việc quản lý và tra cứu văn bằng, chứng chỉ lên hệ thống trực tuyến (Đại học Kinh tế Quốc dân [3]); bộ mẫu làm điều tương tự cho giấy xác nhận sinh viên, kèm kiểm chứng bằng mã QR. Ở khối trường học, hệ thống HEMIS của Bộ đã quản lý 470 cơ sở đào tạo, nhưng nhiều trường vẫn duy trì các hệ thống rời rạc, và mô hình dùng chung nền tảng giữa các trường chưa phát triển mạnh [4].

## 5. Có dễ triển khai không?

Một lệnh dựng cả hệ thống (`./scripts/up.sh`); máy mới chạy doanh nghiệp mẫu. Tổ chức khác dùng chế độ sạch (`./scripts/init-env.sh --sach "<Tên đơn vị>"`): không dữ liệu mẫu, tự đặt tên tổ chức và từ ngữ, nạp danh sách nhân sự từ CSV ([DEPLOY_FOR_ORGANIZATION.md](guides/DEPLOY_FOR_ORGANIZATION.md)), đăng nhập bằng Google Workspace ([SSO_GOOGLE.md](guides/SSO_GOOGLE.md)). Đối tượng là tổ chức nhỏ không có đội IT.

## Nguồn

Truy cập 26/10/2026 (nguồn 1 đến 4) và 10/11/2026 (nguồn 5 đến 8):

1. HUTECH, [Hướng dẫn 3 bước thực hiện giấy xác nhận sinh viên trực tuyến](https://www.hutech.edu.vn/homepage/tin-hutech/14627824-huong-dan-3-buoc-thuc-hien-giay-xac-nhan-sinh-vien-truc-tuyen).
2. Tuổi Trẻ TP.HCM, [video về giấy tờ giả dùng để trốn nghĩa vụ quân sự](https://www.facebook.com/tuoitreTPHCMyeunuoc/videos/1039239621581382/) (Facebook).
3. Đại học Kinh tế Quốc dân, [Hệ thống quản lý văn bằng chứng chỉ](https://vbcc.neu.edu.vn/).
4. Nguyễn Duy Hiệu, [Chuyển đổi số trong các trường đại học công lập: Thực trạng và giải pháp](https://nghiencuu.tapchikinhtetaichinh.vn/chuyen-doi-so-trong-cac-truong-dai-hoc-cong-lap-thuc-trang-va-giai-phap-170527.html), Tạp chí Kinh tế - Tài chính (470 cơ sở trên HEMIS, bảng 1, và hai nhận định trích từ bài này).
5. einvoice.vn, [Chi phí bị loại khi thanh tra thuế](https://einvoice.vn/tin-tuc/chi-phi-bi-loai-khi-thanh-tra-thue), 06/07/2026.
6. [Điều 41 Luật Kế toán 2015](https://hethongphapluat.com/luat-ke-toan-2015/dieu-41) (thời hạn lưu trữ tài liệu kế toán).
7. Báo Đầu tư, [Báo cáo thường niên chuyển đổi số doanh nghiệp 2022: chỉ có 22% doanh nghiệp làm chủ công nghệ](https://baodautu.vn/bao-cao-thuong-nien-chuyen-doi-so-doanh-nghiep-2022-chi-co-22-doanh-nghiep-lam-chu-cong-nghe-d184282.html), 17/02/2023 (số 48,8% trích từ bài báo, không phải từ báo cáo gốc).
8. Mekong ASEAN, [Chi phí đầu tư là rào cản lớn nhất đối với doanh nghiệp chuyển đổi số](https://mekongasean.vn/chi-phi-dau-tu-la-rao-can-lon-nhat-doi-voi-doanh-nghiep-chuyen-doi-so-5496.html), 20/07/2022 (số liệu của báo cáo 2021, trích từ bài báo).
